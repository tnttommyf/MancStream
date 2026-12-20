package com.mancstream.iptv;

import android.app.*;
import android.content.*;
import android.os.IBinder;

/** Keeps the active media session eligible for background playback. */
public class AudioService extends Service {
    @Override public int onStartCommand(Intent intent,int flags,int id){
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("audio","MancStream Audio",NotificationManager.IMPORTANCE_LOW));
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE);
        startForeground(30,new Notification.Builder(this,"audio")
            .setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("MancStream")
            .setContentIntent(open).setOngoing(true).build());
        return START_NOT_STICKY;
    }
    @Override public IBinder onBind(Intent intent){return null;}
}
