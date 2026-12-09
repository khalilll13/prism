package tn.esprit.prism.auth;

import jakarta.servlet.http.HttpServletRequest;

/** Where a request comes from, for the login history: IP address, browser, device, location. */
public record Client(String ip, String userAgent, String browser, String device, String location) {

    public static Client of(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");          // set by the Nginx front end
        String ip = forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
        String agent = request.getHeader("User-Agent");
        agent = agent == null ? "" : agent.substring(0, Math.min(agent.length(), 400));
        return new Client(ip, agent, browser(agent), device(agent), location(ip));
    }

    static String browser(String agent) {
        if (agent.contains("Edg/")) {
            return "Edge";
        }
        if (agent.contains("OPR/") || agent.contains("Opera")) {
            return "Opera";
        }
        if (agent.contains("Firefox/")) {
            return "Firefox";
        }
        if (agent.contains("Chrome/")) {
            return "Chrome";
        }
        if (agent.contains("Safari/")) {
            return "Safari";
        }
        return agent.isBlank() ? "Unknown browser" : "Other browser";
    }

    static String device(String agent) {
        if (agent.contains("iPhone")) {
            return "iPhone";
        }
        if (agent.contains("iPad")) {
            return "iPad";
        }
        if (agent.contains("Android")) {
            return agent.contains("Mobile") ? "Android phone" : "Android tablet";
        }
        if (agent.contains("Windows")) {
            return "Windows computer";
        }
        if (agent.contains("Mac OS X")) {
            return "Mac";
        }
        if (agent.contains("Linux")) {
            return "Linux computer";
        }
        return "Unknown device";
    }

    /** There is no IP location database here: local and private addresses are named, others left empty. */
    static String location(String ip) {
        if (ip == null) {
            return null;
        }
        if (ip.equals("127.0.0.1") || ip.equals("0:0:0:0:0:0:0:1") || ip.equals("::1")) {
            return "This computer";
        }
        if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.matches("172\\.(1[6-9]|2\\d|3[01])\\..*")) {
            return "Local network";
        }
        return null;
    }
}
