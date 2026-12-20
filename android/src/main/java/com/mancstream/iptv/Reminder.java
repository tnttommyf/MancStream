package com.mancstream.iptv;

import android.app.*;
import android.content.*;

public class Reminder extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent){
        NotificationManager manager=context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("library","MancStream",NotificationManager.IMPORTANCE_DEFAULT));
        String text=intent.getStringExtra("text");
        if(text==null||!manager.areNotificationsEnabled())return;
        Notification n=new Notification.Builder(context,"library").setContentTitle("MancStream")
            .setContentText(text).setSmallIcon(android.R.drawable.ic_media_play)
            .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build();
        manager.notify(text.hashCode(),n);
    }
}
