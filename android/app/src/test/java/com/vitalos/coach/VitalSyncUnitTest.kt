package com.vitalos.coach

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VitalSyncUnitTest {
    @Test
    fun endpointRouter_buildsCloudAndLanRoutesCleanly() {
        val cloudBase = EndpointRouter.DEFAULT_CLOUD_FUNCTIONS_BASE
        assertEquals("$cloudBase/ingest-health", EndpointRouter.healthIngestUrl(cloudBase))
        assertEquals("$cloudBase/analyze-meal", EndpointRouter.analyzeMealUrl(cloudBase))
        assertEquals("$cloudBase/daily-summary", EndpointRouter.dailySummaryUrl(cloudBase))
        assertEquals("$cloudBase/log-workout", EndpointRouter.logWorkoutUrl(cloudBase))

        val lanBase = "http://192.168.1.7:3000/"
        assertEquals("http://192.168.1.7:3000/api/ingest/health", EndpointRouter.healthIngestUrl(lanBase))
        assertEquals("http://192.168.1.7:3000/api/nutrition/analyze", EndpointRouter.analyzeMealUrl(lanBase))
    }

    @Test
    fun healthConnectEngine_definesAllEightScopes() {
        assertEquals(8, HealthConnectSyncEngine.REQUIRED_PERMISSIONS.size)
        assertTrue(HealthConnectSyncEngine.REQUIRED_PERMISSIONS.any { it.contains("READ_SLEEP") })
        assertTrue(HealthConnectSyncEngine.REQUIRED_PERMISSIONS.any { it.contains("READ_STEPS") })
        assertFalse(HealthConnectSyncEngine.REQUIRED_PERMISSIONS.any { it.contains("WRITE_") })
    }
}
