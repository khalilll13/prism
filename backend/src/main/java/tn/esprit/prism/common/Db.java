package tn.esprit.prism.common;

import java.sql.Connection;
import java.sql.Date;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.function.Supplier;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Plain JDBC with a small connection pool.
 *
 * Rows come back as maps with camelCase keys, ready to send as JSON:
 *   first_name -> firstName, a DATETIME -> "2026-12-09T10:00:00Z", a DATE -> "1969-08-21",
 *   and a column ending in _json is parsed: reasons_json -> reasons (a list).
 */
@Component
public class Db {

    private final String url;
    private final String user;
    private final String password;
    private final Json json;
    private final BlockingQueue<Connection> pool = new ArrayBlockingQueue<>(10);
    private final ThreadLocal<Connection> transaction = new ThreadLocal<>();

    public Db(@Value("${prism.db.url}") String url,
              @Value("${prism.db.user}") String user,
              @Value("${prism.db.password}") String password,
              Json json) {
        this.url = url;
        this.user = user;
        this.password = password;
        this.json = json;
    }

    // ---------- reading ----------

    public List<Map<String, Object>> list(String sql, Object... args) {
        return run(connection -> {
            try (PreparedStatement statement = prepare(connection, sql, args); ResultSet rows = statement.executeQuery()) {
                List<Map<String, Object>> out = new ArrayList<>();
                ResultSetMetaData meta = rows.getMetaData();
                while (rows.next()) {
                    out.add(toMap(rows, meta));
                }
                return out;
            }
        });
    }

    /** The first row, or null. */
    public Map<String, Object> one(String sql, Object... args) {
        List<Map<String, Object>> rows = list(sql, args);
        return rows.isEmpty() ? null : rows.get(0);
    }

    public long count(String sql, Object... args) {
        Map<String, Object> row = one(sql, args);
        Object value = row == null ? null : row.values().iterator().next();
        return value == null ? 0 : ((Number) value).longValue();
    }

    // ---------- writing ----------

    /** INSERT, UPDATE or DELETE; returns the number of rows changed. */
    public int update(String sql, Object... args) {
        return run(connection -> {
            try (PreparedStatement statement = prepare(connection, sql, args)) {
                return statement.executeUpdate();
            }
        });
    }

    /** Run several statements as one transaction: all of them are saved, or none. */
    public <T> T inTransaction(Supplier<T> work) {
        if (transaction.get() != null) {
            return work.get();
        }
        Connection connection = borrow();
        try {
            connection.setAutoCommit(false);
            transaction.set(connection);
            T result = work.get();
            connection.commit();
            return result;
        } catch (RuntimeException error) {
            rollback(connection);
            throw error;
        } catch (SQLException error) {
            rollback(connection);
            throw new IllegalStateException(error);
        } finally {
            transaction.remove();
            try {
                connection.setAutoCommit(true);
            } catch (SQLException ignored) {
                // the connection is checked before its next use
            }
            giveBack(connection);
        }
    }

    public void runScript(String script) {
        for (String sql : script.split(";\\s*(\\r?\\n|$)")) {
            if (!sql.isBlank()) {
                update(sql.trim());
            }
        }
    }

    // ---------- conversions ----------

    public static Timestamp time(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    /** An ISO text ("2026-12-09T10:00:00Z" or "2026-12-09") as a timestamp, or null. */
    public static Timestamp time(String iso) {
        if (iso == null || iso.isBlank()) {
            return null;
        }
        if (iso.length() == 10) {
            return Timestamp.from(LocalDate.parse(iso).atStartOfDay().toInstant(java.time.ZoneOffset.UTC));
        }
        return Timestamp.from(Instant.parse(iso.endsWith("Z") || iso.contains("+") ? iso : iso + "Z"));
    }

    public static Date date(String iso) {
        return iso == null || iso.isBlank() ? null : Date.valueOf(LocalDate.parse(iso.substring(0, 10)));
    }

    private Map<String, Object> toMap(ResultSet rows, ResultSetMetaData meta) throws SQLException {
        Map<String, Object> row = new LinkedHashMap<>();
        for (int i = 1; i <= meta.getColumnCount(); i++) {
            String column = meta.getColumnLabel(i).toLowerCase();
            Object value = rows.getObject(i);
            if (column.endsWith("_json")) {
                column = column.substring(0, column.length() - 5);
                value = value == null ? null : json.parse(value.toString());
            } else if (value instanceof Timestamp t) {
                value = t.toInstant().toString();
            } else if (value instanceof java.time.LocalDateTime t) {
                value = t.toInstant(java.time.ZoneOffset.UTC).toString();
            } else if (value instanceof Date d) {
                value = d.toLocalDate().toString();
            } else if (value instanceof LocalDate d) {
                value = d.toString();
            } else if (value instanceof java.sql.Clob clob) {
                value = clob.getSubString(1, (int) clob.length());
            }
            row.put(camel(column), value);
        }
        return row;
    }

    private static String camel(String column) {
        StringBuilder out = new StringBuilder();
        boolean upper = false;
        for (char c : column.toCharArray()) {
            if (c == '_') {
                upper = true;
            } else {
                out.append(upper ? Character.toUpperCase(c) : c);
                upper = false;
            }
        }
        return out.toString();
    }

    // ---------- connections ----------

    private interface Work<T> {
        T apply(Connection connection) throws SQLException;
    }

    private <T> T run(Work<T> work) {
        Connection inTransaction = transaction.get();
        if (inTransaction != null) {
            try {
                return work.apply(inTransaction);
            } catch (SQLException error) {
                throw new IllegalStateException(error.getMessage(), error);
            }
        }
        Connection connection = borrow();
        try {
            return work.apply(connection);
        } catch (SQLException error) {
            throw new IllegalStateException(error.getMessage(), error);
        } finally {
            giveBack(connection);
        }
    }

    private PreparedStatement prepare(Connection connection, String sql, Object... args) throws SQLException {
        PreparedStatement statement = connection.prepareStatement(sql);
        for (int i = 0; i < args.length; i++) {
            Object arg = args[i];
            if (arg instanceof Instant instant) {
                arg = Timestamp.from(instant);
            }
            statement.setObject(i + 1, arg);
        }
        return statement;
    }

    private Connection borrow() {
        Connection connection;
        while ((connection = pool.poll()) != null) {
            try {
                if (connection.isValid(1)) {
                    return connection;
                }
            } catch (SQLException ignored) {
                // try the next one
            }
            close(connection);
        }
        try {
            return DriverManager.getConnection(url, user, password);
        } catch (SQLException error) {
            throw new IllegalStateException("Cannot connect to the database: " + error.getMessage(), error);
        }
    }

    private void giveBack(Connection connection) {
        if (!pool.offer(connection)) {
            close(connection);
        }
    }

    private static void rollback(Connection connection) {
        try {
            connection.rollback();
        } catch (SQLException ignored) {
            // nothing more to do
        }
    }

    private static void close(Connection connection) {
        try {
            connection.close();
        } catch (SQLException ignored) {
            // already closed
        }
    }
}
