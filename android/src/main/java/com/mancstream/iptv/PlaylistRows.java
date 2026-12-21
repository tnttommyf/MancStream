package com.mancstream.iptv;

import java.net.URL;
import java.util.regex.Pattern;
import org.json.*;
import java.util.*;
import java.io.IOException;
import java.util.regex.Matcher;
import java.security.MessageDigest;

final class PlaylistRows {
    private static final Pattern EPISODE=Pattern.compile("(?i)\\b(?:s\\d{1,3}\\s*e\\d{1,4}|\\d{1,3}x\\d{1,3})\\b");
    static boolean allowed(URL url,JSONObject source){
        return !url.getHost().isEmpty()&&url.getUserInfo()==null&&
            ("https".equals(url.getProtocol())||("http".equals(url.getProtocol())&&MediaNetwork.plainMedia(source)));
    }
    static String kind(URL url,String group,String title,JSONObject meta){
        String path=url.getPath().toLowerCase(Locale.ROOT);
        String tag=(meta.optString("type")+" "+meta.optString("tvg-type")+" "+group).toLowerCase(Locale.ROOT);
        if(path.startsWith("/live/"))return "live";
        if(path.startsWith("/series/")||EPISODE.matcher(title).find()||tag.contains("serie")||tag.contains("shows"))return "series";
        if(path.startsWith("/movie/")||tag.matches(".*(movie|film|vod|kino|cinema).*")||
           path.matches(".*[.](mp4|mkv|avi|m4v|mov|webm|wmv|mpg)$"))return "movies";
        return "live";
    }
    static String logo(URL base,String value,JSONObject source){
        if(value.trim().isEmpty())return "";
        try{
            URL url=new URL(base,value.trim().replace("&amp;","&"));
            return allowed(url,source)?url.toString():"";
        }catch(Exception e){return "";}
    }
    static JSONArray parse(String body,URL base,JSONObject o,Map<String,String> urls)throws Exception{
        if(base!=null&&body.contains("#EXT-X-")){
            body="#EXTINF:-1,"+o.optString("name","Stream")+"\n"+base;
        }
        if(!body.contains("#EXTINF")&&!body.contains("#EXTM3U"))throw new IOException();
        JSONArray list=new JSONArray();
        Pattern attr=Pattern.compile("([\\w-]+)=\"([^\"]*)\"");
        JSONObject meta=new JSONObject();
        String name="";
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        for(String raw:body.split("\n")){
            String line=raw.trim();
            if(line.startsWith("\uFEFF"))line=line.substring(1);
            if(line.startsWith("#EXTINF:")){
                meta=new JSONObject();
                Matcher m=attr.matcher(line);
                while(m.find())meta.put(m.group(1).toLowerCase(Locale.ROOT),m.group(2));
                int comma=line.replaceAll("\"[^\"]*\"","").indexOf(',');
                boolean quote=false;
                for(int i=0;i<line.length();i++){
                    if(line.charAt(i)=='"')quote=!quote;
                    if(!quote&&line.charAt(i)==','){comma=i;break;}
                }
                name=comma<0?"":line.substring(comma+1).trim();
            }else if(line.startsWith("#EXTGRP:"))meta.put("group-title",line.substring(8));
            else if(!line.isEmpty()&&!line.startsWith("#")){
                URL u;
                try{u=new URL(base,line);}catch(Exception e){meta=new JSONObject();name="";continue;}
                if(!PlaylistRows.allowed(u,o)){meta=new JSONObject();name="";continue;}
                String key=Base64.getEncoder().encodeToString(sha.digest(u.toString().getBytes("UTF-8")));
                String group=meta.optString("group-title","Other");
                String type=PlaylistRows.kind(u,group,name,meta);
                JSONObject clean=new JSONObject();
                for(String k:new String[]{"collection","cast","director","year","plot","release","tvg-id","catchup-source","trailer","intro","recap"})if(meta.has(k))clean.put(k,meta.get(k));
                if(urls.put(key,u.toString())==null)list.put(new JSONObject().put("name",name.isEmpty()?meta.optString("tvg-name","Stream"):name)
                    .put("group",group).put("kind",type).put("id",key).put("meta",clean).put("logo",PlaylistRows.logo(base,meta.optString("tvg-logo"),o)));
                meta=new JSONObject();name="";
            }
        }
        return list;
    }
}
