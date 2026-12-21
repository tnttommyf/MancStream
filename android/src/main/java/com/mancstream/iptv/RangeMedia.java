package com.mancstream.iptv;

import android.media.MediaDataSource;
import java.io.*;
import okhttp3.*;

/** Platform extractor fallback. Keep credentials and redirect policy inside the same
 * transport as Media3. Never give the system service a provider URL. */
final class RangeMedia extends MediaDataSource {
    private final OkHttpClient client;
    private final Request request;
    private volatile Call pending;
    private volatile boolean closed;
    private Response response;
    private InputStream data;
    private long size=-1, cursor=-1;
    RangeMedia(OkHttpClient client,String url){
        this.client=client;
        request=new Request.Builder().url(url).header("Accept-Encoding","identity").build();
    }
    private void connect(long position)throws IOException{
        if(response!=null)response.close();
        data=null;
        pending=client.newCall(request.newBuilder().header("Range","bytes="+position+"-").build());
        if(closed)throw new IOException();
        response=pending.execute();
        if(response.code()==206){
            String range=response.header("Content-Range","");
            if(!range.startsWith("bytes "+position+"-"))throw new IOException();
            try{size=Long.parseLong(range.substring(range.indexOf('/')+1));}catch(NumberFormatException ignored){}
        }else if(response.code()==200&&position==0)size=response.body().contentLength();
        else throw new IOException();
        data=response.body().byteStream();cursor=position;
    }
    @Override public synchronized long getSize()throws IOException{
        if(!closed&&data==null)connect(0);
        return size;
    }
    @Override public synchronized int readAt(long position,byte[] buffer,int offset,int count)throws IOException{
        if(closed||position<0||size>=0&&position>=size)return -1;
        if(count==0)return 0;
        if(data==null||position!=cursor)connect(position);
        int n=data.read(buffer,offset,count);
        if(n>0)cursor+=n;
        return n;
    }
    @Override public void close(){
        closed=true;
        Call call=pending;
        if(call!=null)call.cancel();
        synchronized(this){if(response!=null)response.close();data=null;}
    }
}
