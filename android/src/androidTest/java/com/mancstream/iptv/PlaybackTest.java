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
            boolean ready=false;
            for(int i=0;i<60&&!ready;i++){
                CountDownLatch callback=new CountDownLatch(1);
                final String[] result={null};
                app.onActivity(a->a.web.evaluateJavascript("Boolean(window.androidLibrary&&document.querySelector('nav button'))",v->{
                    result[0]=v;callback.countDown();
                }));
                callback.await(2,TimeUnit.SECONDS);
                ready="true".equals(result[0]);
                if(!ready)Thread.sleep(1000);
            }
            long until=System.currentTimeMillis()+360000;
            app.onActivity(a->{
                a.setClock(until);
                try{
                    a.selected="local";
                    a.sources.put("local",new JSONObject().put("name","Fixture").put("kind","provider").put("allowHTTP",true));
                    for(String id:new String[]{"hls.m3u8","h264.ts"}){
                        JSONObject row=new JSONObject().put("id",id).put("name","Test "+id).put("group","Test").put("kind","live").put("meta",new JSONObject());
                        a.items.put(row);
                        a.byId.put(id,row);
                        a.streams.put(id,"http://127.0.0.1:8080/"+id);
                    }
                }catch(Exception e){throw new AssertionError(e);}
            });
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
                assertTrue("No video frame for "+file,frame.await(50,TimeUnit.SECONDS));
                app.onActivity(a->assertEquals(until,a.deadline));
            }
            CountDownLatch switched=new CountDownLatch(1);
            app.onActivity(a->{
                ExoPlayer first=a.player;
                try{
                    java.lang.reflect.Method tune=MainActivity.class.getDeclaredMethod("tune",int.class);
                    tune.setAccessible(true);
                    tune.invoke(a,1);
                }catch(Exception e){throw new AssertionError(e);}
                assertSame(first,a.player);
                assertEquals("h264.ts",a.current);
                a.player.addListener(new Player.Listener(){
                    @Override public void onRenderedFirstFrame(){switched.countDown();}
                });
            });
            assertTrue("No video after changing channel",switched.await(50,TimeUnit.SECONDS));
            final MainActivity[] activity=new MainActivity[1];
            final ExoPlayer[] original=new ExoPlayer[1];
            app.onActivity(a->{activity[0]=a;original[0]=a.player;a.pip();});
            Thread.sleep(5000);
            CountDownLatch playing=new CountDownLatch(1);
            androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                ExoPlayer p=original[0];
                if(p.isPlaying())playing.countDown();
                p.addListener(new Player.Listener(){
                    @Override public void onIsPlayingChanged(boolean running){if(running)playing.countDown();}
                });
            });
            playing.await(40,TimeUnit.SECONDS);
            androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{
                MainActivity a=activity[0];
                assertTrue(a.isInPictureInPictureMode());
                assertSame(original[0],a.player);
                assertTrue("PiP state="+a.player.getPlaybackState()+" requested="+a.player.getPlayWhenReady()+
                    " error="+a.player.getPlayerError(),a.player.isPlaying());
                assertEquals(until,a.deadline);
                a.setClock(System.currentTimeMillis()-1);
                assertNull(a.player);
            });
            assertTrue("Android catalogue UI did not start",ready);
        }
    }
}
