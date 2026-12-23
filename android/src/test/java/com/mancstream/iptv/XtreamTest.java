package com.mancstream.iptv;

import org.junit.Test;
import static org.junit.Assert.*;
import org.json.*;
import java.util.*;

public class XtreamTest {
    @Test public void catalogue()throws Exception{
        JSONObject source=new JSONObject().put("value","http://127.0.0.1:8080/test")
            .put("user","a+b &").put("pass","p?/+#").put("allowHTTP",true);
        Xtream client=new Xtream(source);
        Map<String,String> urls=new HashMap<>();
        JSONArray items=client.catalogue(urls,stage->{});
        assertEquals("",client.warning);
        assertEquals(12002,items.length());
        JSONArray guide=client.guide("51");
        assertEquals(2,guide.length());
        assertEquals("Now",guide.getJSONObject(0).getString("title"));
        assertEquals("Next",guide.getJSONObject(1).getString("title"));
        assertEquals(guide.getJSONObject(0).getLong("end"),guide.getJSONObject(1).getLong("start"));
        assertEquals(0,client.guide("bad").length());
        assertEquals(3,client.account.getInt("max_connections"));
        assertEquals("get_live_categories",items.getJSONObject(0).getString("group"));
        assertEquals("http://127.0.0.1:8080/logos/news.png",items.getJSONObject(0).getString("logo"));
        assertEquals("get_vod_categories",items.getJSONObject(1).getString("group"));
        assertTrue(urls.get("xc-movie-1").endsWith("/1.mkv"));
        String[] vod=client.vod("xc-movie-1");
        assertTrue(vod[0].endsWith("/movie/a%2Bb%20%26/p%3F%2F%2B%23/1.mp4"));
        assertTrue(vod[1].endsWith("/poster.jpg"));
        javax.crypto.KeyGenerator generator=javax.crypto.KeyGenerator.getInstance("AES");
        javax.crypto.SecretKey key=generator.generateKey();
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        CatalogFile.write(bytes,key,source,client.account,"get_series:dns",items,urls);
        byte[] snapshot=bytes.toByteArray();
        CatalogFile restored=CatalogFile.read(new java.io.ByteArrayInputStream(snapshot),key,source);
        assertEquals(12002,restored.rows.length());
        assertEquals(urls,restored.urls);
        CatalogFile shows=CatalogFile.read(new java.io.ByteArrayInputStream(snapshot),key,source,Collections.singleton("series"));
        assertEquals(1,shows.rows.length());
        assertTrue(shows.urls.isEmpty());
        assertEquals("get_series:dns",restored.warning);
        assertTrue(CatalogFile.matches(source.toString(),new JSONObject(source.toString()).put("name","Rename")));
        assertFalse(CatalogFile.matches(source.toString(),new JSONObject(source.toString()).put("user","different")));
        byte[] truncated=Arrays.copyOf(snapshot,snapshot.length-1);
        try{CatalogFile.read(new java.io.ByteArrayInputStream(truncated),key,source);fail("Expected truncated cache rejection");}
        catch(java.io.EOFException expected){}
        snapshot[50]^=1;
        try{CatalogFile.read(new java.io.ByteArrayInputStream(snapshot),key,source);fail("Expected damaged cache rejection");}
        catch(javax.crypto.AEADBadTagException expected){}
        assertEquals("dns",Xtream.reason(new java.io.IOException(new java.net.UnknownHostException())));
        JSONObject series=items.getJSONObject(12001);
        assertEquals("get_series_categories",series.getString("group"));
        assertEquals("Example S2E3 Pilot",client.episodes(series,urls).getJSONObject(0).getString("name"));
        try{new Xtream(source.put("pass","invalid")).authenticate();fail("Expected login rejection");}
        catch(Xtream.Failure e){assertEquals("auth",e.code);}
    }
}
