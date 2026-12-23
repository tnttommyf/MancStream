package com.mancstream.iptv;

import android.util.AtomicFile;
import android.util.Base64;
import org.json.JSONObject;
import java.io.*;
import java.util.concurrent.*;
import java.security.*;
import okhttp3.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class ContentUpdates {
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final OkHttpClient client=new OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .callTimeout(25,TimeUnit.SECONDS).build();
    private byte[] pending;
    private static String hash(byte[] bytes)throws Exception{
        StringBuilder s=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))s.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        return s.toString();
    }
    private void write(AtomicFile file,byte[] bytes)throws Exception{
        FileOutputStream out=file.startWrite();
        try{out.write(bytes);file.finishWrite(out);}catch(Exception e){file.failWrite(out);throw e;}
    }
    private String read(File dir,String key)throws Exception{
        dir.mkdirs();
        AtomicFile manifest=new AtomicFile(new File(dir,"catalog.json"));
        if(key.equals("local"))return manifest.getBaseFile().exists()?new String(manifest.readFully(),UTF_8):"{}";
        if(key.equals("commit")&&pending!=null){write(manifest,pending);pending=null;return "OK";}
        AtomicFile secret=new AtomicFile(new File(dir,"installation"));
        if(!secret.getBaseFile().exists()){
            byte[] random=new byte[32];new SecureRandom().nextBytes(random);
            write(secret,hash(random).getBytes(UTF_8));
        }
        byte[] token=secret.readFully();
        if(key.equals("id"))return hash(token).substring(0,20);
        boolean catalog=key.equals("catalog");
        if(!catalog&&!key.matches("[0-9a-f]{64}"))throw new IOException();
        AtomicFile file=new AtomicFile(new File(dir,key));
        if(!catalog&&file.getBaseFile().exists()){
            byte[] bytes=file.readFully();
            if(key.equals(hash(bytes)))return Base64.encodeToString(bytes,Base64.NO_WRAP);
        }
        Request req=new Request.Builder().url("https://mancstream.tommyf.prod.page/v1/"+(catalog?"catalog":"asset/"+key))
            .header("Authorization","Bearer "+new String(token,UTF_8)).build();
        try(Response r=client.newCall(req).execute()){
            if(r.code()==403)return "DENIED";
            if(r.code()!=200||r.body()==null||r.body().contentLength()>4194304)throw new IOException();
            byte[] bytes=r.body().bytes();
            if(bytes.length>4194304)throw new IOException();
            if(catalog){pending=bytes;return new String(bytes,UTF_8);}
            if(!key.equals(hash(bytes)))throw new IOException();
            write(file,bytes);return Base64.encodeToString(bytes,Base64.NO_WRAP);
        }
    }
    void request(MainActivity host,String key,int n){
        queue.execute(()->{
            String result="";
            try{result=read(new File(host.getNoBackupFilesDir(),"content240"),key);}catch(Exception ignored){}
            String reply="window.contentReply("+n+","+JSONObject.quote(result)+")";
            host.runOnUiThread(()->host.js(reply));
        });
    }
    void close(){queue.shutdownNow();client.dispatcher().cancelAll();}
}
