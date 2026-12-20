package vn.edu.hust.nhom9.di_cho_tien_loi

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Kênh thông báo đẩy (Android 8+): IMPORTANCE_HIGH để hiện banner nổi và phát âm thanh.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel("pantrio_default", "Nhắc hạn và công việc", NotificationManager.IMPORTANCE_HIGH)
            channel.description = "Nhắc thực phẩm sắp hết hạn, danh sách đi chợ được giao"
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }
}
