package com.mancstream.iptv;

import android.util.AtomicFile;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;
import java.util.concurrent.*;
import java.security.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class ContentUpdates {
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private static String hash(byte[] bytes)throws Exception{
        StringBuilder s=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))s.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        return s.toString();
    }
    private String read(File dir,String key)throws Exception{
        AtomicFile manifest=new AtomicFile(new File(dir,"catalog.json"));
        if(key.equals("local"))return manifest.getBaseFile().exists()?new String(manifest.readFully(),UTF_8):"{}";
        if(!key.matches("[0-9a-f]{64}"))throw new IOException();
        byte[] bytes=new AtomicFile(new File(dir,key)).readFully();
        if(!key.equals(hash(bytes)))throw new IOException();
        return Base64.encodeToString(bytes,Base64.NO_WRAP);
    }
    void request(MainActivity host,String key,int n){
        queue.execute(()->{
            String result="";
            try{result=read(new File(host.getNoBackupFilesDir(),"content240"),key);}catch(Exception ignored){}
            String reply="window.contentReply("+n+","+JSONObject.quote(result)+")";
            host.runOnUiThread(()->host.js(reply));
        });
    }
    void close(){queue.shutdownNow();}
}
