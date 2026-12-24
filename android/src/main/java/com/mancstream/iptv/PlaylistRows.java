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
    private static final Pattern CINEMA_STATION=Pattern.compile("(?i)^[a-z]{2,3}[^a-z0-9]+(?:cinema|kino|[a-z]+\\s+select\\s+(?:cinema|kino))\\s*$");
    private static final Pattern BROADCAST=Pattern.compile("(?iu)\\b(?:24\\s*[/x-]\\s*7|ppv|live[ -]*events?|sports?\\s*(?:sender|events?)|film\\s*sender|boxing\\s*pass)\\b");
    static String kind(URL url,String group,String title,JSONObject meta){
        String path=url.getPath().toLowerCase(Locale.ROOT);
        if(path.contains("/live/"))return "live";
        if(path.contains("/series/"))return "series";
        if(path.contains("/movie/"))return "movies";
        for(String field:new String[]{"tvg-type","type"}){
            switch(meta.optString(field).toLowerCase(Locale.ROOT)){
                case "live":case "tv":case "channel":case "radio":case "event":case "ppv":return "live";
                case "series":case "serie":case "episode":case "show":return "series";
                case "movie":case "movies":case "film":case "vod":return "movies";
            }
        }
        String tag=group.toLowerCase(Locale.ROOT);
        boolean file=path.matches(".*[.](mp4|mkv|avi|m4v|mov|webm|wmv|mpg)$");
        if(!file&&(CINEMA_STATION.matcher(group).matches()||BROADCAST.matcher(group+" "+title).find()))return "live";
        if(EPISODE.matcher(title).find())return "series";
        if(!file&&(path.endsWith(".ts")||!meta.optString("tvg-id").isEmpty()))return "live";
        if(tag.contains("serie")||tag.contains("shows"))return "series";
        if(file||tag.matches(".*(movie|film|vod|kino|cinema).*"))return "movies";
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
        Set<String> variants=new HashSet<>();
        Pattern attr=Pattern.compile("([\\w-]+)=\"([^\"]*)\"");
        JSONObject meta=new JSONObject();
        String name="";
        MessageDigest sha=MessageDigest.getInstance("SHA-256");
        for(String raw:body.split("\n")){
            String line=raw.trim();
            if(line.startsWith("\uFEFF"))line=line.substring(1);
            if(line.regionMatches(true,0,"#EXTINF:",0,8)){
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
            }else if(line.regionMatches(true,0,"#EXTGRP:",0,8))meta.put("group-title",line.substring(8));
            else if(!line.isEmpty()&&!line.startsWith("#")){
                URL u;
                try{u=new URL(base,line);}catch(Exception e){meta=new JSONObject();name="";continue;}
                if(!PlaylistRows.allowed(u,o)){meta=new JSONObject();name="";continue;}
                String key=Base64.getEncoder().encodeToString(sha.digest(u.toString().getBytes("UTF-8")));
                String group=meta.optString("group-title","Other");
                if(name.isEmpty())name=meta.optString("tvg-name","Stream");
                String type=PlaylistRows.kind(u,group,name,meta);
                JSONObject clean=new JSONObject();
                for(String k:new String[]{"tvg-name","tvg-language","tvg-country","tvg-quality","language","country","quality","original-title","collection","cast","director","year","plot","release","tvg-id","catchup-source","trailer","intro","recap"})if(meta.has(k))clean.put(k,meta.get(k));
                StringBuilder identity=new StringBuilder(key).append('\0').append(name).append('\0').append(group).append('\0').append(type);
                for(String field:new String[]{"tvg-id","tvg-name","tvg-language","tvg-country","tvg-quality","language","country","quality","original-title"})
                    identity.append('\0').append(meta.optString(field));
                String variant=Base64.getEncoder().encodeToString(sha.digest(identity.toString().getBytes("UTF-8")));
                if(!variants.add(variant)){meta=new JSONObject();name="";continue;}
                // Preserve the URL key for the original row and use a distinct key for aliases.
                if(urls.containsKey(key))key=variant;
                urls.put(key,u.toString());
                list.put(new JSONObject().put("name",name)
                    .put("group",group).put("kind",type).put("id",key).put("meta",clean).put("logo",PlaylistRows.logo(base,meta.optString("tvg-logo"),o)));
                meta=new JSONObject();name="";
            }
        }
        return list;
    }
}
