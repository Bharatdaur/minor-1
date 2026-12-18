package com.ecoquest.backend.service;

import com.ecoquest.backend.entity.Student;
import com.ecoquest.backend.repository.StudentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** LeaderboardService – top students by EcoPoints, with shortened names and no contact details. */
@Service
@RequiredArgsConstructor
public class LeaderboardService {

    private static final int SIZE = 20;

    private final StudentRepository studentRepository;

    @Transactional(readOnly = true)
    public ResponseEntity<Map<String, Object>> getLeaderboard(Authentication viewer) {
        boolean isStudent = viewer.getAuthorities().stream().anyMatch(a -> "ROLE_STUDENT".equals(a.getAuthority()));
        String email = isStudent ? viewer.getName() : null;

        List<Map<String, Object>> entries = new ArrayList<>();
        int rank = 0;
        int previous = -1;
        for (Student student : studentRepository.findLeaders(PageRequest.of(0, SIZE))) {
            // Equal points share a rank.
            if (student.getEcopoints() != previous) {
                rank = entries.size() + 1;
                previous = student.getEcopoints();
            }
            entries.add(entry(rank, student, student.getEmail().equals(email)));
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("entries", entries);
        body.put("me", email == null ? null : studentRepository.findByEmail(email)
                .map(me -> entry((int) studentRepository.countAhead(me.getEcopoints()) + 1, me, true))
                .orElse(null));
        return ResponseEntity.ok(body);
    }

    private Map<String, Object> entry(int rank, Student student, boolean isMe) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("rank", rank);
        item.put("name", shortName(student.getName()));
        item.put("ecopoints", student.getEcopoints());
        item.put("is_me", isMe);
        return item;
    }

    /** "Rahul Kumar Verma" becomes "Rahul V." */
    static String shortName(String name) {
        String[] parts = name.trim().split("\\s+");
        if (parts.length == 1) {
            return parts[0];
        }
        String last = parts[parts.length - 1];
        return parts[0] + " " + last.substring(0, last.offsetByCodePoints(0, 1)) + ".";
    }
}
