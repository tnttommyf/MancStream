package com.mancstream.iptv;

import androidx.test.core.app.ActivityScenario;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class PlaybackTest {
    @Test public void actualActivityPlayback() throws Exception {
        try(ActivityScenario<MainActivity> app=ActivityScenario.launch(MainActivity.class)){
            long until=System.currentTimeMillis()+90000;
            app.onActivity(a->a.setClock(until));
            for(String file:new String[]{"redirect","h264.mkv","hls.m3u8"}){
                CountDownLatch frame=new CountDownLatch(1);
                app.onActivity(a->{
                    a.streams.put(file,"http://127.0.0.1:8080/"+file);
                    a.play(file,0,false,new JSONObject());
                    a.player.setRepeatMode(Player.REPEAT_MODE_ONE);
                    a.player.addListener(new Player.Listener(){
                        @Override public void onRenderedFirstFrame(){frame.countDown();}
                    });
                });
                assertTrue("No video frame for "+file,frame.await(20,TimeUnit.SECONDS));
                app.onActivity(a->assertEquals(until,a.deadline));
            }
            final MainActivity[] activity=new MainActivity[1];
            final ExoPlayer[] original=new ExoPlayer[1];
            app.onActivity(a->{activity[0]=a;original[0]=a.player;a.pip();});
            Thread.sleep(2500);
            androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                MainActivity a=activity[0];
                assertTrue(a.isInPictureInPictureMode());
                assertSame(original[0],a.player);
                assertTrue(a.player.isPlaying());
                a.setClock(System.currentTimeMillis()-1);
                assertNull(a.player);
            });
        }
    }
}
