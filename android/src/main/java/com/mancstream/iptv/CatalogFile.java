package com.mancstream.iptv;

import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.io.*;
import java.util.*;
import java.nio.ByteBuffer;
import java.security.SecureRandom;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Independently authenticated pages. The authenticated row count rejects truncation. */
final class CatalogFile {
    private static final int MAGIC=0x4d534332;
    final JSONArray rows=new JSONArray();
    final Map<String,String> urls=new HashMap<>();
    JSONObject account=new JSONObject();
    String warning="";
    private static byte[] aad(byte[] nonce,int index){
        return ByteBuffer.allocate(20).put(nonce).putInt(index).array();
    }
    private static void writePage(DataOutputStream out,SecretKey key,byte[] nonce,int i,String json)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key);
        cipher.updateAAD(aad(nonce,i));
        byte[] data=cipher.doFinal(json.getBytes(UTF_8));
        if(data.length>8388608)throw new IOException();
        out.writeInt(data.length);out.write(cipher.getIV());out.write(data);
    }
    private static String readPage(DataInputStream in,SecretKey key,byte[] nonce,int i)throws Exception{
        int size=in.readInt();
        if(size<16||size>8388608)throw new IOException();
        byte[] iv=new byte[12],data=new byte[size];
        in.readFully(iv);in.readFully(data);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,iv));
        cipher.updateAAD(aad(nonce,i));
        return new String(cipher.doFinal(data),UTF_8);
    }
    static void write(OutputStream stream,SecretKey key,JSONObject source,JSONObject account,String warning,JSONArray rows,Map<String,String> urls)throws Exception{
        DataOutputStream out=new DataOutputStream(new BufferedOutputStream(stream));
        byte[] nonce=new byte[16];new SecureRandom().nextBytes(nonce);
        out.writeInt(MAGIC);out.write(nonce);
        writePage(out,key,nonce,-1,new JSONObject().put("source",source.toString()).put("count",rows.length())
            .put("account",account).put("warning",warning).toString());
        for(int start=0;start<rows.length();start+=128){
            if(Thread.interrupted())throw new InterruptedIOException();
            JSONArray page=new JSONArray();
            for(int i=start;i<Math.min(rows.length(),start+128);i++){
                JSONObject row=rows.getJSONObject(i);
                page.put(new JSONObject().put("row",row).put("url",urls.get(row.getString("id"))));
            }
            writePage(out,key,nonce,start,page.toString());
        }
        out.flush();
    }
    static boolean matches(String encoded,JSONObject source)throws JSONException{
        JSONObject old=new JSONObject(encoded);
        for(String k:new String[]{"kind","value","user","pass","allowHTTP"})
            if(!old.optString(k).equals(source.optString(k)))return false;
        return true;
    }
    static CatalogFile read(InputStream stream,SecretKey key,JSONObject source)throws Exception{
        return read(stream,key,source,null);
    }
    static CatalogFile read(InputStream stream,SecretKey key,JSONObject source,Set<String> kinds)throws Exception{
        DataInputStream in=new DataInputStream(new BufferedInputStream(stream));
        if(in.readInt()!=MAGIC)return null; // 2.2.1
        byte[] nonce=new byte[16];in.readFully(nonce);
        JSONObject header=new JSONObject(readPage(in,key,nonce,-1));
        if(!matches(header.getString("source"),source))throw new Xtream.Failure("manual");
        CatalogFile result=new CatalogFile();
        result.account=header.getJSONObject("account");result.warning=header.optString("warning");
        int count=header.getInt("count");
        if(count<=0)throw new IOException();
        for(int start=0;start<count;start+=128){
            JSONArray page=new JSONArray(readPage(in,key,nonce,start));
            if(page.length()!=Math.min(128,count-start))throw new IOException();
            for(int i=0;i<page.length();i++){
                JSONObject pair=page.getJSONObject(i),row=pair.getJSONObject("row");
                if(kinds!=null&&!kinds.contains(row.optString("kind")))continue;
                result.rows.put(row);
                if(pair.has("url"))result.urls.put(row.getString("id"),pair.getString("url"));
            }
        }
        if(in.read()!=-1)throw new IOException();
        return result;
    }
}
