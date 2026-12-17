package com.ecoquest.backend.controller;

import com.ecoquest.backend.service.ActivityService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * ActivityController – Public REST controller for viewing and listing activities.
 *
 * Endpoints:
 *   GET /activity?cursor=<string>
 *   GET /activity/<activity_slug>
 */
@RestController
@RequestMapping("/activity")
@RequiredArgsConstructor
public class ActivityController {

    private final ActivityService activityService;

    @GetMapping
    public ResponseEntity<Map<String, Object>> getActivities(
            @RequestParam(required = false) String cursor) {
        return activityService.getActivities(cursor);
    }

    @GetMapping("/{activitySlug}")
    public ResponseEntity<Map<String, Object>> getActivityBySlug(@PathVariable String activitySlug) {
        return activityService.getActivityBySlug(activitySlug);
    }
}
