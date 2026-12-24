package com.mancstream.iptv;

import okhttp3.mockwebserver.*;
import java.net.*;
import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import okhttp3.*;
import org.json.*;
import org.junit.*;
import static org.junit.Assert.*;

public class AndroidRepairTest {
    private MockWebServer server;
    private String root;
    @Before public void setup() throws Exception {
        server=new MockWebServer();
        server.setDispatcher(new okhttp3.mockwebserver.Dispatcher(){
          @Override public MockResponse dispatch(RecordedRequest request){
            HttpUrl uri=request.getRequestUrl();
            String q=uri.query(),path=uri.encodedPath();
            String data="";
            int status=200;
            if(path.equals("/redirect")){
                return new MockResponse().setResponseCode(302).setHeader("Location",root.replace("127.0.0.1","localhost")+"/live/stream.ts");
            }else if(path.equals("/live/stream.ts")){
                data="segment";status=206;
            }else if(q==null)status=404;
            else if(!q.contains("action="))data="{\"user_info\":{\"auth\":1}}";
            else if(q.contains("categories"))data="[{\"category_id\":1,\"category_name\":\"A\"},{\"category_id\":2,\"category_name\":\"B\"}]";
            else if(q.contains("live_streams"))data="[{\"stream_id\":5,\"name\":\"Live\",\"category_id\":1}]";
            else if(q.contains("vod_streams")){
                if(q.contains("category_id=2"))status=503;
                else data="{\"data\":[{\"id\":12,\"title\":\"Film\",\"category_id\":1,\"container_extension\":\"mkv\"}]}";
            }else if(q.contains("get_series"))data=q.contains("category_id=2")?"{\"8\":{\"id\":8,\"name\":\"From\",\"category_id\":2}}":"[]";
            return new MockResponse().setResponseCode(status).setBody(data);
          }
        });
        server.start(InetAddress.getByName("127.0.0.1"),0);
        root="http://127.0.0.1:"+server.getPort();
    }
    @After public void close()throws Exception{server.shutdown();}
    @Test public void redirectsAndRange() throws Exception {
        OkHttpClient pool=new OkHttpClient();
        Request request=new Request.Builder().url(root+"/redirect").header("Range","bytes=0-6").build();
        try(Response r=MediaNetwork.client(pool,true).newCall(request).execute()){
            assertEquals(206,r.code());assertEquals("localhost",r.request().url().host());
            assertEquals("bytes=0-6",r.request().header("Range"));assertEquals("segment",r.body().string());
        }
        try{MediaNetwork.client(pool,false).newCall(request).execute().close();fail();}catch(UnknownServiceException expected){}
    }
    @Test public void partialCatalogue() throws Exception {
        JSONObject source=new JSONObject().put("value",root).put("user","test").put("pass","test").put("allowHTTP",true);
        Xtream client=new Xtream(source);
        Map<String,String> urls=new HashMap<>();
        JSONArray data=client.catalogue(urls,stage->{});
        assertEquals(3,data.length());
        assertEquals("From",data.getJSONObject(2).getString("name"));
        assertEquals("B",data.getJSONObject(2).getString("group"));
        assertTrue(urls.get("xc-movie-12").endsWith("/12.mkv"));
        assertEquals("get_vod_streams:http503",client.warning);
        JSONArray previous=new JSONArray("[{\"kind\":\"movies\",\"id\":\"old\"},{\"kind\":\"live\",\"id\":\"gone\"}]");
        client.retainIncomplete(data,urls,previous,Collections.singletonMap("old","old-url"));
        assertEquals(4,data.length());assertEquals("old-url",urls.get("old"));
    }
    @Test public void mixedM3u() throws Exception {
        JSONObject source=new JSONObject().put("kind","link");
        String body="#EXTM3U\n#EXTINF:-1 tvg-logo=\"/art.png\",From S02E03\nhttp://cdn.example/1.mkv\n#EXTINF:-1,Film\nfilm.mp4\n#EXTINF:-1,TV\n/live/a.ts";
        Map<String,String> urls=new HashMap<>();
        JSONArray rows=PlaylistRows.parse(body,new URL("https://media.example/catalog"),source,urls);
        assertEquals(3,rows.length());
        assertEquals("series",rows.getJSONObject(0).getString("kind"));
        assertEquals("https://media.example/art.png",rows.getJSONObject(0).getString("logo"));
        assertEquals("movies",rows.getJSONObject(1).getString("kind"));
        assertEquals("live",rows.getJSONObject(2).getString("kind"));
        assertTrue(urls.containsValue("http://cdn.example/1.mkv"));
    }
    @Test public void playlistAliasesAndBroadcasts() throws Exception {
        String first="#EXTINF:-1 tvg-name=\"True Crime\" group-title=\"DE Doku Serien 24/7\",DE HD\nhttps://example.com/1\n";
        String alias="#EXTINF:-1 tvg-name=\"True Crime\" group-title=\"UK Cinema\",UK FHD\nhttps://example.com/1\n";
        String body="#EXTM3U\n"+first+alias+alias+"#EXTINF:-1 group-title=\"PPV | Live Event\",Tyson Fury\nhttps://example.com/2\n"+
            "#EXTINF:-1 group-title=\"24/7\",Recorded\nhttps://example.com/movie/3.mp4\n#EXTINF:-1,Show S01E01\nhttps://example.com/series/4.mkv";
        JSONObject source=new JSONObject().put("kind","link");
        URL base=new URL("https://example.com/list");
        Map<String,String> urls=new HashMap<>();
        JSONArray rows=PlaylistRows.parse(body,base,source,urls);
        assertEquals(5,urls.size());
        assertEquals(5,rows.length());
        assertEquals("True Crime",rows.getJSONObject(0).getJSONObject("meta").getString("tvg-name"));
        JSONArray again=PlaylistRows.parse(body,base,source,new HashMap<>());
        String[] kinds={"live","live","live","movies","series"};
        for(int i=0;i<5;i++){
            assertEquals(kinds[i],rows.getJSONObject(i).getString("kind"));
            assertEquals(rows.getJSONObject(i).getString("id"),again.getJSONObject(i).getString("id"));
        }
    }
}
