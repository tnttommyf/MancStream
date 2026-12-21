package com.mancstream.iptv;

import okhttp3.mockwebserver.*;
import org.json.*;
import org.junit.*;
import java.util.*;
import java.net.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

public class SeriesRequestsTest {
    private final MockWebServer server=new MockWebServer();
    private final AtomicInteger lookups=new AtomicInteger();
    private JSONObject source;
    @Before public void setup()throws Exception{
        server.start(InetAddress.getByName("127.0.0.1"),0);
        source=new JSONObject().put("value","http://localhost:"+server.getPort()+"/test")
            .put("user","test").put("pass","test").put("allowHTTP",true);
    }
    @After public void close()throws Exception{server.shutdown();}
    private void reply(String body){
        server.enqueue(new MockResponse().setHeader("Connection","close").setBody(body));
    }
    private void base(){
        reply("{\"user_info\":{\"auth\":1}}");
        String groups="[{\"category_id\":1,\"category_name\":\"Group\"}]";
        reply(groups);reply("[{\"stream_id\":1,\"category_id\":1}]");
        reply(groups);reply("[{\"stream_id\":2,\"category_id\":1}]");
        reply(groups);
    }
    private Xtream client(int failures)throws Exception{
        return new Xtream(source,new SeriesRequests(host->{
            assertEquals("localhost",host);
            int i=lookups.incrementAndGet();
            if(i>1&&i<=1+failures)throw new UnknownHostException();
            return Collections.singletonList(InetAddress.getByName("127.0.0.1"));
        },1,1,1));
    }
    @Test public void intermittentDnsOnlyRetriesSeries()throws Exception{
        base();
        reply("[{\"series_id\":3,\"name\":\"From\",\"category_id\":1}]");
        reply("{\"episodes\":{\"1\":[{\"id\":40,\"episode_num\":1}],\"2\":[{\"episode_id\":41,\"episode_num\":2}]}}");
        Xtream x=client(3);
        Map<String,String> urls=new HashMap<>();
        JSONArray data=x.catalogue(urls,stage->{});
        assertEquals("",x.warning);assertEquals(3,data.length());assertEquals(5,lookups.get());
        assertEquals(2,x.episodes(data.getJSONObject(2),urls).length());
        assertEquals(8,server.getRequestCount());
        for(int i=0;i<6;i++)server.takeRequest();
        assertEquals("get_series",server.takeRequest().getRequestUrl().queryParameter("action"));
        assertEquals("3",server.takeRequest().getRequestUrl().queryParameter("series_id"));
    }
    @Test public void failedDnsPreservesPreviousSeries()throws Exception{
        base();Xtream x=client(99);
        Map<String,String> urls=new HashMap<>();
        JSONArray rows=x.catalogue(urls,stage->{});
        assertEquals("get_series:dns",x.warning);assertEquals(9,lookups.get());
        x.retainIncomplete(rows,urls,new JSONArray("[{\"id\":\"old\",\"kind\":\"series\"}]"),Collections.emptyMap());
        assertEquals(3,rows.length());assertEquals("old",rows.getJSONObject(2).getString("id"));
    }
    @Test public void forbiddenIsNotRetried()throws Exception{
        base();server.enqueue(new MockResponse().setResponseCode(403));
        Xtream x=client(0);x.catalogue(new HashMap<>(),stage->{});
        assertEquals("get_series:http403",x.warning);assertEquals(7,server.getRequestCount());
    }
    @Test public void repairWithoutReimportingMoviesOrLive()throws Exception{
        reply("{\"user_info\":{\"auth\":1}}");
        reply("[{\"category_id\":1,\"category_name\":\"Drama\"}]");
        reply("[{\"series_id\":42,\"name\":\"From\",\"category_id\":1}]");
        JSONArray old=new JSONArray("[{\"kind\":\"live\",\"id\":\"a\",\"meta\":{}},{\"kind\":\"movies\",\"id\":\"b\",\"meta\":{}}]");
        Map<String,String> paths=new HashMap<>();
        paths.put("a","live");paths.put("b","movie");
        RefreshRows snapshot=new RefreshRows(old,paths);
        Map<String,String> next=new HashMap<>();
        Xtream x=client(4);
        JSONArray result=x.catalogue(next,stage->{},snapshot,true);
        assertEquals("",x.warning);assertEquals(3,result.length());
        assertSame(old.getJSONObject(0),result.getJSONObject(0));
        assertEquals(paths,next);assertEquals("From",result.getJSONObject(2).getString("name"));
        assertEquals(3,server.getRequestCount());server.takeRequest();server.takeRequest();
        assertEquals("1",server.takeRequest().getRequestUrl().queryParameter("category_id"));
        next.put("a","bad");
        JSONArray partial=snapshot.preserve(result,next);
        assertEquals(3,partial.length());assertEquals(paths,next);
        assertSame(old.getJSONObject(1),snapshot.reuse(new JSONObject(old.getJSONObject(1).toString())));
    }
}
