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
        assertEquals(3,client.account.getInt("max_connections"));
        assertEquals("get_live_categories",items.getJSONObject(0).getString("group"));
        assertEquals("http://127.0.0.1:8080/logos/news.png",items.getJSONObject(0).getString("logo"));
        assertEquals("get_vod_categories",items.getJSONObject(1).getString("group"));
        assertTrue(urls.get("xc-movie-1").endsWith("/1.mkv"));
        JSONObject series=items.getJSONObject(12001);
        assertEquals("get_series_categories",series.getString("group"));
        assertEquals("Example S2E3 Pilot",client.episodes(series,urls).getJSONObject(0).getString("name"));
        try{new Xtream(source.put("pass","invalid")).authenticate();fail("Expected login rejection");}
        catch(Xtream.Failure e){assertEquals("auth",e.code);}
    }
}
