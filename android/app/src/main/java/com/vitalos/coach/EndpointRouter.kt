package com.vitalos.coach

import org.json.JSONObject

object EndpointRouter {
    const val DEFAULT_CLOUD_FUNCTIONS_BASE =
        "https://uagnyaecczyzrdztlvin.supabase.co/functions/v1"

    fun normalizeBaseUrl(rawUrl: String?): String {
        val trimmed = rawUrl.orEmpty().trim().trimEnd('/')
        return trimmed.ifBlank { DEFAULT_CLOUD_FUNCTIONS_BASE }
    }

    fun healthIngestUrl(baseUrl: String?): String {
        val clean = normalizeBaseUrl(baseUrl)
        if (clean.endsWith("/ingest-health") || clean.endsWith("/api/ingest/health")) {
            return clean
        }
        return if (clean.contains("/functions/v1")) {
            "$clean/ingest-health"
        } else {
            "$clean/api/ingest/health"
        }
    }

    fun analyzeMealUrl(baseUrl: String?): String {
        val clean = normalizeBaseUrl(baseUrl)
        if (clean.endsWith("/analyze-meal") || clean.endsWith("/api/nutrition/analyze")) {
            return clean
        }
        return if (clean.contains("/functions/v1")) {
            "$clean/analyze-meal"
        } else {
            "$clean/api/nutrition/analyze"
        }
    }

    fun dailySummaryUrl(baseUrl: String?): String {
        val clean = normalizeBaseUrl(baseUrl)
        if (clean.endsWith("/daily-summary")) return clean
        return if (clean.contains("/functions/v1")) {
            "$clean/daily-summary"
        } else {
            "$clean/api/nutrition"
        }
    }

    fun logWorkoutUrl(baseUrl: String?): String {
        val clean = normalizeBaseUrl(baseUrl)
        if (clean.endsWith("/log-workout")) return clean
        return if (clean.contains("/functions/v1")) {
            "$clean/log-workout"
        } else {
            "$clean/api/workouts"
        }
    }

    fun buildMealPayloadJson(
        dateIso: String,
        mealType: String,
        notes: String,
        imageBase64: String,
        mimeType: String = "image/jpeg",
        save: Boolean = true
    ): JSONObject {
        val normalizedType = when (mealType.lowercase().trim()) {
            "breakfast", "lunch", "dinner", "snack", "drink" -> mealType.lowercase().trim()
            else -> "lunch"
        }
        return JSONObject().apply {
            put("date", dateIso)
            put("meal_type", normalizedType)
            if (notes.isNotBlank()) put("notes", notes.trim())
            if (imageBase64.isNotBlank()) {
                put("imageBase64", imageBase64)
                put("mimeType", mimeType)
            }
            put("save", save)
        }
    }
}
