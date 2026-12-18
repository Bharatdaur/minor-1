package com.ecoquest.backend.service;

import com.ecoquest.backend.entity.Activity;
import com.ecoquest.backend.repository.ActivityRepository;
import com.ecoquest.backend.security.AuthHelper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * ActivityService – Public read operations for activities (list with cursor pagination & detail view).
 */
@Service
@RequiredArgsConstructor
public class ActivityService {

    private static final int DEFAULT_PAGE_SIZE = 10;

    private final ActivityRepository activityRepository;
    private final ObjectMapper objectMapper;

    /**
     * GET /activity?cursor=<string>
     * Returns paginated list of activities ordered by activity_id ascending.
     */
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getActivities(String cursor) {
        Pageable pageable = PageRequest.of(0, DEFAULT_PAGE_SIZE + 1);
        List<Activity> fetched;

        if (AuthHelper.isBlank(cursor)) {
            fetched = activityRepository.findFirstPage(pageable);
        } else {
            long cursorId;
            try {
                cursorId = Long.parseLong(cursor.trim());
                if (cursorId < 0) {
                    return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid cursor parameter.");
                }
            } catch (NumberFormatException ex) {
                return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Invalid cursor parameter.");
            }
            fetched = activityRepository.findAfterCursor(cursorId, pageable);
        }

        boolean hasMore = fetched.size() > DEFAULT_PAGE_SIZE;
        List<Activity> pageItems = hasMore ? fetched.subList(0, DEFAULT_PAGE_SIZE) : fetched;

        List<Map<String, Object>> activitySummaries = new ArrayList<>();
        for (Activity activity : pageItems) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("activity_id", activity.getActivity_id());
            item.put("slug", activity.getSlug());
            item.put("type", activity.getType().name());
            item.put("author_name", activity.getAuthor().getName());
            item.put("title", activity.getTitle());
            item.put("description", activity.getDescription());
            activitySummaries.add(item);
        }

        String nextCursor = (hasMore && !pageItems.isEmpty())
                ? String.valueOf(pageItems.get(pageItems.size() - 1).getActivity_id())
                : null;

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("hasmore", hasMore);
        body.put("cursor", nextCursor);
        body.put("activities", activitySummaries);
        return ResponseEntity.ok(body);
    }

    /**
     * GET /activity/<activity_slug>
     * Returns the full Activity object for the given slug.
     */
    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getActivityBySlug(String slug) {
        if (AuthHelper.isBlank(slug)) {
            return AuthHelper.errorResponse(HttpStatus.BAD_REQUEST, "Activity slug is required.");
        }

        Optional<Activity> activityOpt = activityRepository.findBySlug(slug);
        if (activityOpt.isEmpty()) {
            return AuthHelper.errorResponse(HttpStatus.NOT_FOUND, "Activity not found.");
        }

        return ResponseEntity.ok(toPublicMap(activityOpt.get()));
    }

    /** What anyone may see: no right answers, no student work, and the teacher's name instead of their email. */
    private Map<String, Object> toPublicMap(Activity activity) {
        Map<String, Object> map = toFullActivityMap(activity);
        if (map.get("quiz") instanceof ObjectNode quiz) {
            quiz.path("questions").forEach(question -> {
                if (question instanceof ObjectNode fields) {
                    fields.remove("ans");
                }
            });
        }
        return map;
    }

    /** Everything about an activity except student work. Only for its own teacher. */
    public Map<String, Object> toFullActivityMap(Activity activity) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("activity_id", activity.getActivity_id());
        map.put("type", activity.getType().name());
        map.put("author_name", activity.getAuthor().getName());
        map.put("title", activity.getTitle());
        map.put("description", activity.getDescription());
        map.put("content", activity.getContent());
        map.put("slug", activity.getSlug());
        map.put("quiz", parseJsonSafely(activity.getQuiz()));
        map.put("evidences", promptsOnly(activity.getEvidences()));
        map.put("submissions", activity.getSubmissions());
        return map;
    }

    /** Older activities still hold student work next to the teacher's prompts. It must never leave the server. */
    private ArrayNode promptsOnly(String rawJson) {
        ArrayNode prompts = objectMapper.createArrayNode();
        JsonNode stored = parseJsonSafely(rawJson);
        if (stored != null && stored.isArray()) {
            stored.forEach(item -> {
                if (!item.has("student_email")) {
                    prompts.add(item);
                }
            });
        }
        return prompts;
    }

    private JsonNode parseJsonSafely(String rawJson) {
        if (AuthHelper.isBlank(rawJson)) {
            return null;
        }
        try {
            return objectMapper.readTree(rawJson);
        } catch (JsonProcessingException ex) {
            return null;
        }
    }
}
