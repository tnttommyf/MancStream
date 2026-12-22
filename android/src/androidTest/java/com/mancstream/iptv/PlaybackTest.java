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
    private static void waitFor(java.util.function.BooleanSupplier check) throws Exception {
        android.app.Instrumentation inst=androidx.test.platform.app.InstrumentationRegistry.getInstrumentation();
        java.util.concurrent.atomic.AtomicBoolean ok=new java.util.concurrent.atomic.AtomicBoolean();
        for(int i=0;i<200;i++){
            inst.runOnMainSync(()->ok.set(check.getAsBoolean()));
            if(ok.get())return;
            Thread.sleep(100);
        }
        fail("Video state did not settle");
    }
    @Test public void automaticPipAndWake() throws Exception {
        try(ActivityScenario<MainActivity> app=ActivityScenario.launch(MainActivity.class)){
            android.app.Instrumentation inst=androidx.test.platform.app.InstrumentationRegistry.getInstrumentation();
            MainActivity[] ref=new MainActivity[1];
            app.onActivity(a->ref[0]=a);
            MainActivity a=ref[0];
            Thread.sleep(5000);
            app.onActivity(v->{try{v.selected="local";v.sources.put("local",new JSONObject().put("name","Fixture").put("kind","provider").put("allowHTTP",true));}catch(Exception e){throw new AssertionError(e);}});
            for(String kind:new String[]{"movies","series","live"}){
                app.onActivity(v->{
                    try{
                        String id="wake-"+kind;
                        JSONObject row=new JSONObject().put("id",id).put("name","Fixture").put("group","Test").put("kind",kind).put("meta",new JSONObject());
                        v.items.put(row);v.byId.put(id,row);
                        v.streams.put(id,"http://127.0.0.1:8080/sync.mp4");
                        v.play(id,0,false,new JSONObject());
                    }catch(Exception e){throw new AssertionError(e);}
                });
                waitFor(()->a.player!=null&&a.player.isPlaying()&&a.video.getKeepScreenOn());
                app.onActivity(v->v.player.pause());
                waitFor(()->!a.video.getKeepScreenOn());
                app.onActivity(v->v.player.play());
                waitFor(()->a.player.isPlaying()&&a.video.getKeepScreenOn());
                if(!kind.equals("live")){
                    app.onActivity(v->{v.stopVideo(false);assertFalse(v.video.getKeepScreenOn());});
                }
            }
            ExoPlayer[] original=new ExoPlayer[1];
            long[] start=new long[1];
            app.onActivity(v->{original[0]=v.player;start[0]=v.player.getCurrentPosition();});
            try(android.os.ParcelFileDescriptor fd=inst.getUiAutomation().executeShellCommand("input keyevent KEYCODE_HOME")){
                new android.os.ParcelFileDescriptor.AutoCloseInputStream(fd).read();
            }
            waitFor(()->a.isInPictureInPictureMode()&&a.player==original[0]&&a.player.isPlaying()&&a.player.getCurrentPosition()>start[0]+1200);
            // Expand the actual system PiP window, without launching a second Activity.
            android.app.UiAutomation ui=inst.getUiAutomation();
            android.accessibilityservice.AccessibilityServiceInfo info=ui.getServiceInfo();
            info.flags|=android.accessibilityservice.AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS;
            ui.setServiceInfo(info);
            Thread.sleep(1000);
            android.graphics.Rect bounds=new android.graphics.Rect();
            for(android.view.accessibility.AccessibilityWindowInfo w:ui.getWindows())
                if(w.isInPictureInPictureMode())w.getBoundsInScreen(bounds);
            assertFalse("No PiP window",bounds.isEmpty());
            for(int i=0;i<2;i++){
                try(android.os.ParcelFileDescriptor fd=ui.executeShellCommand("input tap "+bounds.centerX()+" "+bounds.centerY())){
                    new android.os.ParcelFileDescriptor.AutoCloseInputStream(fd).read();
                }
                Thread.sleep(950);
                if(!a.isInPictureInPictureMode())break;
            }
            waitFor(()->!a.isInPictureInPictureMode()&&a.player==original[0]&&a.player.isPlaying());
            inst.runOnMainSync(()->{a.stopVideo(false);assertFalse(a.video.getKeepScreenOn());});
        }
    }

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
