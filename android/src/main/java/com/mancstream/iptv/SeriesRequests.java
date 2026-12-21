package com.mancstream.iptv;

import com.google.gson.Strictness;
import com.google.gson.stream.JsonReader;
import java.io.*;
import java.util.concurrent.TimeUnit;
import okhttp3.*;

/** Xtream series metadata only. Never share headers or redirects with playback. */
final class SeriesRequests {
    private static final OkHttpClient POOL=new OkHttpClient.Builder()
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
        .connectTimeout(8,TimeUnit.SECONDS).readTimeout(60,TimeUnit.SECONDS).build();
    private final OkHttpClient client;
    private final long[] delays;
    SeriesRequests(){this(Dns.SYSTEM,1000,3000,8000);}
    SeriesRequests(Dns dns,long... delays){
        this.client=dns==Dns.SYSTEM?POOL:POOL.newBuilder().dns(dns).connectionPool(new ConnectionPool()).build();
        this.delays=delays;
    }
    interface Read<T>{T read(JsonReader reader)throws Exception;}
    <T>T fetch(String api,String action,Read<T> read)throws Exception{
        if(!action.matches("get_series(_categories|_info)?(&((category|series)_id)=[0-9]+)?"))
            throw new Xtream.Failure("address");
        HttpUrl url=HttpUrl.get(api+"&action="+action);
        for(int i=0;;i++){
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
            try{return once(url,read);}
            catch(Exception e){
                if(i==delays.length||Thread.currentThread().isInterrupted())throw e;
                String code=Xtream.reason(e);
                boolean dns="dns".equals(code);
                if(!dns&&!(i==0&&java.util.Arrays.asList("timeout","connect","http502","http503","http504","network","format").contains(code)))throw e;
                try{Thread.sleep(delays[i]);}
                catch(InterruptedException interrupted){Thread.currentThread().interrupt();throw new InterruptedIOException();}
            }
        }
    }
    private <T>T once(HttpUrl url,Read<T> read)throws Exception{
        for(int n=0;n<4;n++){
            Request request=new Request.Builder().url(url).header("Accept","application/json")
                .header("User-Agent","MancStream/2.2.4 (Android)").build();
            try(Response response=client.newCall(request).execute()){
                if(response.isRedirect()){
                    String location=response.header("Location");
                    HttpUrl next=location==null?null:url.resolve(location);
                    if(next==null||!url.host().equals(next.host())||url.isHttps()&&!next.isHttps()
                        ||!next.username().isEmpty()||!next.password().isEmpty())throw new Xtream.Failure("redirect");
                    url=next;continue;
                }
                if(!response.isSuccessful())throw new Xtream.Failure("http"+response.code());
                try(JsonReader reader=new JsonReader(new BufferedReader(response.body().charStream(),65536))){
                    reader.setStrictness(Strictness.STRICT);
                    T value=read.read(reader);
                    if(reader.peek()!=com.google.gson.stream.JsonToken.END_DOCUMENT)throw new Xtream.Failure("format");
                    return value;
                }
            }
        }
        throw new Xtream.Failure("redirect");
    }
}
