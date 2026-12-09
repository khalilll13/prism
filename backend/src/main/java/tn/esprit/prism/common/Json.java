package tn.esprit.prism.common;

import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Component;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** JSON in and out, for the columns that keep a list or a small object (reasons, preferences, ...). */
@Component
public class Json {

    private final JsonMapper mapper = JsonMapper.builder().build();

    public String write(Object value) {
        return value == null ? null : mapper.writeValueAsString(value);
    }

    public Object parse(String text) {
        return text == null ? null : mapper.readValue(text, Object.class);
    }

    public Map<String, Object> parseObject(String text) {
        return mapper.readValue(text, new TypeReference<Map<String, Object>>() { });
    }

    public List<Object> parseList(String text) {
        return mapper.readValue(text, new TypeReference<List<Object>>() { });
    }
}
