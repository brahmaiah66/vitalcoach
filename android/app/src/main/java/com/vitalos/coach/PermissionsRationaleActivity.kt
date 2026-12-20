package com.vitalos.coach

import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.graphics.toColorInt

class PermissionsRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val pad = (24 * resources.displayMetrics.density).toInt()
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            setBackgroundColor("#09090B".toColorInt())
        }

        val title = TextView(this).apply {
            text = "VitalOS Privacy & Health Connect Usage"
            textSize = 20f
            setTextColor("#FAFAFA".toColorInt())
        }

        val body = TextView(this).apply {
            text = "\nVitalOS reads your Samsung Watch telemetry (Steps, Active Calories, Sleep Stages, Resting Heart Rate, Heart Rate, HRV, Weight, and Workouts) from Android Health Connect and sends it securely over HTTPS directly to your personal VitalOS Supabase Edge Function.\n\nNo third-party analytics or cloud brokers are used. VitalOS provides general performance and fitness coaching only—not medical advice."
            textSize = 14f
            setTextColor("#A1A1AA".toColorInt())
        }

        val closeBtn = Button(this).apply {
            text = "Close"
            setOnClickListener { finish() }
        }

        container.addView(title)
        container.addView(body)
        container.addView(closeBtn)

        val scroll = ScrollView(this).apply {
            setBackgroundColor("#09090B".toColorInt())
            addView(container)
        }
        setContentView(scroll)
    }
}
