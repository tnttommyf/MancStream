package com.mancstream.iptv;

import android.app.*;
import android.content.*;
import android.os.*;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import java.lang.ref.WeakReference;

public final class RadioService extends Service {
    private static WeakReference<MainActivity> screen=new WeakReference<>(null);
    private final Handler main=new Handler(Looper.getMainLooper());
    private ExoPlayer audio;
    private int retries;
    private String name;
    private final Runnable expire=()->{notifyPage("",true);stopSelf();};
    private final Runnable stable=()->retries=0;
    private final Runnable reconnect=()->{if(audio!=null){audio.prepare();audio.play();}};
    static void command(MainActivity owner,String op,String value,String title){
        screen=new WeakReference<>(owner);
        Intent i=new Intent(owner,RadioService.class).setAction(op).putExtra("value",value).putExtra("title",title);
        if("radio".equals(op)&&value.isEmpty()){owner.stopService(i);return;}
        owner.startService(i);
    }
    private void notifyPage(String text,boolean ended){
        MainActivity a=screen.get();
        if(a!=null)a.js("window.radioEvent&&window.radioEvent("+org.json.JSONObject.quote(text)+","+ended+")");
    }
    private void retry(){
        main.removeCallbacks(reconnect);
        if(retries>=4){notifyPage("failed",true);stopSelf();return;}
        main.postDelayed(reconnect,1000L<<retries++);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent==null)return START_NOT_STICKY;
        String value=intent.getStringExtra("value");
        if("stop".equals(intent.getAction())){expire.run();return START_NOT_STICKY;}
        if("radioTimer".equals(intent.getAction())){
            if(audio==null){stopSelf();return START_NOT_STICKY;}
            main.removeCallbacks(expire);
            int minutes=Integer.parseInt(value);
            if(minutes>0)main.postDelayed(expire,minutes*60000L);
            return START_NOT_STICKY;
        }
        try{
            if(value==null||!value.startsWith("https://"))throw new IllegalArgumentException();
            name=intent.getStringExtra("title");
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel("radio","MancStream Radio",NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop=PendingIntent.getService(this,33,new Intent(this,RadioService.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE);
            startForeground(33,new Notification.Builder(this,"radio").setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(name).setOngoing(true).addAction(android.R.drawable.ic_media_pause,"Stop",stop).build());
            main.removeCallbacks(reconnect);main.removeCallbacks(stable);retries=0;
            if(audio==null){
                audio=new ExoPlayer.Builder(this).build();
                audio.setAudioAttributes(AudioAttributes.DEFAULT,true);
                audio.addListener(new Player.Listener(){
                    public void onPlayerError(PlaybackException error){retry();}
                    public void onPlaybackStateChanged(int state){if(state==Player.STATE_ENDED)retry();}
                    public void onIsPlayingChanged(boolean playing){
                        main.removeCallbacks(stable);
                        if(playing){main.postDelayed(stable,60000);notifyPage(name,false);}
                    }
                    public void onMediaMetadataChanged(MediaMetadata m){
                        if(m.title!=null)notifyPage((m.artist==null?"":m.artist+" · ")+m.title,false);
                    }
                });
            }
            audio.setMediaItem(MediaItem.fromUri(value));audio.prepare();audio.play();
        }catch(RuntimeException e){notifyPage("failed",true);stopSelf();}
        return START_NOT_STICKY;
    }
    @Override public void onDestroy(){main.removeCallbacksAndMessages(null);if(audio!=null)audio.release();audio=null;super.onDestroy();}
    @Override public IBinder onBind(Intent intent){return null;}
}
