package com.mancstream.iptv;

import androidx.test.core.app.ActivityScenario;
import java.util.concurrent.*;
import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class CatalogueTest {
    private void waitFor(ActivityScenario<MainActivity> app,String expression)throws Exception{
        for(int i=0;i<100;i++){
            ArrayBlockingQueue<String> answer=new ArrayBlockingQueue<>(1);
            app.onActivity(a->a.web.evaluateJavascript("Boolean("+expression+")",s->answer.offer(String.valueOf(s))));
            if("true".equals(answer.poll(3,TimeUnit.SECONDS)))return;
            Thread.sleep(1000);
        }
        app.onActivity(a->fail("Catalogue not visible: "+a.stage+" "+a.reason+" "+a.warning+" count="+a.items.length()));
    }
    @Test public void reload()throws Exception{
        String loaded="lib.selected==='localtest'&&!lib.loading&&!lib.error&&!lib.warning&&items.some(x=>x.kind==='movies')&&items.some(x=>x.kind==='live')&&items.some(x=>x.kind==='series')";
        try(ActivityScenario<MainActivity> app=ActivityScenario.launch(MainActivity.class)){
            waitFor(app,"window.androidLibrary&&document.querySelector('nav button')");
            app.onActivity(a->{
                try{
                    JSONObject source=new JSONObject().put("name","Fixture").put("kind","provider")
                        .put("value","http://127.0.0.1:8081/test").put("user","a+b &").put("pass","p?/+#").put("allowHTTP",true);
                    a.sources.put("localtest",source);
                    a.saveVault();
                    org.json.JSONArray partial=new org.json.JSONArray().put(new JSONObject().put("name","Test")
                        .put("id","xc-live-51").put("kind","live").put("group","Test").put("meta",new JSONObject()));
                    try(java.io.OutputStream out=new java.io.FileOutputStream(a.file("catalog-localtest"))){
                        CatalogFile.write(out,a.key(),source,new JSONObject(),"get_series:timeout",partial,java.util.Collections.emptyMap());
                    }
                    a.open("localtest");
                }catch(Exception e){throw new AssertionError(e);}
            });
            waitFor(app,loaded+"&&lib.stage!=='restore'");
            app.onActivity(a->{try{a.expand(a.items.getJSONObject(a.items.length()-1).getString("id"));}catch(Exception e){throw new AssertionError(e);}});
            waitFor(app,"items.some(x=>x.meta.parentID)");
            CompletableFuture<Boolean> saved=new CompletableFuture<>();
            app.onActivity(a->a.io.execute(()->saved.complete(true)));
            assertTrue(saved.get(60,TimeUnit.SECONDS));
        }
        try(ActivityScenario<MainActivity> app=ActivityScenario.launch(MainActivity.class)){
            waitFor(app,loaded+"&&lib.stage==='restore'&&items.some(x=>x.meta.parentID)");
        }
    }
}
