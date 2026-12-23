package com.mancstream.iptv;

import com.google.gson.*;
import com.google.gson.stream.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.util.*;
import javax.net.ssl.SSLException;

final class Xtream {
    interface Progress { void stage(String action); }
    interface Row { void read(JsonObject item) throws Exception; }
    static class Failure extends IOException {
        final String code;
        Failure(String code){super(code);this.code=code;}
    }
    static String reason(Exception e){
        if(e instanceof Failure)return ((Failure)e).code;
        for(Throwable cause=e;cause!=null;cause=cause.getCause()){
            if(cause instanceof UnknownHostException)return "dns";
            if(cause instanceof SSLException)return "tls";
            if(cause instanceof UnknownServiceException)return "cleartext";
            if(cause instanceof SocketTimeoutException)return "timeout";
        }
        if(e instanceof SocketTimeoutException)return "timeout";
        if(e instanceof SSLException)return "tls";
        if(e instanceof ConnectException)return "connect";
        if(e instanceof JsonParseException||e instanceof MalformedJsonException||e instanceof EOFException||e instanceof IllegalStateException)return "format";
        return "network";
    }
    private static String text(JsonObject obj,String key){
        JsonElement v=obj.get(key);
        return v!=null&&v.isJsonPrimitive()?v.getAsString().trim():"";
    }
    private static long number(JsonObject o,String key){
        try{return Long.parseLong(text(o,key));}catch(NumberFormatException e){return 0;}
    }
    private static String encode(String v)throws Exception{
        return URLEncoder.encode(v,"UTF-8").replace("+","%20").replace("*","%2A").replace("%7E","~");
    }
    private final String base,api,path;
    private final boolean allowHTTP;
    private String liveExt="m3u8";
    final JSONObject account=new JSONObject();
    String warning="";
    private final SeriesRequests series;
    Xtream(JSONObject source)throws Exception{this(source,null);}
    Xtream(JSONObject source,SeriesRequests series)throws Exception{
        this.series=series;
        base=source.getString("value").trim().replaceAll("/+$","").replaceFirst("/(get|player_api)\\.php$","").replaceAll("/+$","");
        URL server=new URL(base);
        if(server.getHost().isEmpty()||server.getPort()==0||server.getPort()>65535||server.getPath().contains("://"))throw new Failure("address");
        allowHTTP=source.optBoolean("allowHTTP")&&server.getProtocol().equals("http");
        if(!(server.getProtocol().equals("https")||allowHTTP)||server.getUserInfo()!=null||server.getQuery()!=null||server.getRef()!=null)throw new Failure("address");
        String user=encode(source.getString("user")),password=encode(source.getString("pass"));
        if(user.isEmpty()||password.isEmpty())throw new Failure("auth");
        api=base+"/player_api.php?username="+user+"&password="+password;
        path="/"+user+"/"+password+"/";
    }
    private JsonReader request(String action)throws Exception{
        try{return connect(action);}
        catch(UnknownHostException|ConnectException|SocketTimeoutException e){
            if(Thread.currentThread().isInterrupted())throw e;
            return connect(action);
        }
    }
    private JsonReader connect(String action)throws Exception{
        URL url=new URL(api+(action.isEmpty()?"":"&action="+action));
        for(int redirects=0;redirects<4;redirects++){
            HttpURLConnection c=(HttpURLConnection)url.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestProperty("Accept","application/json");
            c.setRequestProperty("User-Agent","MancStream/2.2.4 (Android)");
            c.setConnectTimeout(8000);
            c.setReadTimeout(60000);
            int status;
            try{status=c.getResponseCode();}catch(IOException e){c.disconnect();throw e;}
            if(status>=300&&status<400){
                String location=c.getHeaderField("Location");
                c.disconnect();
                if(location==null)throw new Failure("http"+status);
                URL next=new URL(url,location);
                if(!url.getHost().equalsIgnoreCase(next.getHost())||
                    !(next.getProtocol().equals("https")||(url.getProtocol().equals("http")&&next.getProtocol().equals("http"))))
                    throw new Failure("redirect");
                url=next;continue;
            }
            if(status<200||status>=300){c.disconnect();throw new Failure("http"+status);}
            InputStream body=new FilterInputStream(c.getInputStream()){
                @Override public void close()throws IOException{try{super.close();}finally{c.disconnect();}}
            };
            JsonReader reader=new JsonReader(new BufferedReader(new InputStreamReader(body,"UTF-8"),65536));
            reader.setStrictness(Strictness.STRICT);
            return reader;
        }
        throw new Failure("redirect");
    }
    private JsonObject object(String action)throws Exception{
        try(JsonReader r=request(action)){
            JsonElement value=JsonParser.parseReader(r);
            if(!value.isJsonObject())throw new Failure("format");
            return value.getAsJsonObject();
        }
    }
    JSONArray guide(String id)throws Exception{
        if(!id.matches("[0-9]+"))return new JSONArray();
        JsonElement list=object("get_short_epg&stream_id="+id+"&limit=100").get("epg_listings");
        TreeMap<Long,JSONObject> sorted=new TreeMap<>();
        if(list!=null&&list.isJsonArray())for(JsonElement value:list.getAsJsonArray()){
            if(!value.isJsonObject())continue;
            JsonObject row=value.getAsJsonObject();
            try{
                long start=Long.parseLong(text(row,"start_timestamp"))*1000L;
                long end=Long.parseLong(text(row,"stop_timestamp"))*1000L;
                String title=text(row,"title");
                if(end<=start||title.isEmpty())continue;
                try{
                    byte[] data=java.util.Base64.getDecoder().decode(title);
                    String decoded=new String(data,"UTF-8");
                    if(!decoded.contains("\ufffd"))title=decoded;
                }catch(IllegalArgumentException ignored){}
                sorted.put(start,new JSONObject().put("start",start).put("end",end).put("title",title));
            }catch(NumberFormatException ignored){}
        }
        return new JSONArray(sorted.values());
    }
    void authenticate()throws Exception{
        JsonElement info=object("").get("user_info");
        if(info==null||!info.isJsonObject())throw new Failure("format");
        JsonObject user=info.getAsJsonObject();
        String status=text(user,"status").toLowerCase(Locale.ROOT);
        if(Arrays.asList("expired","banned","disabled").contains(status))throw new Failure(status);
        if(!Arrays.asList("1","true").contains(text(user,"auth"))||!(status.isEmpty()||status.equals("active")))throw new Failure("auth");
        for(String key:new String[]{"exp_date","max_connections","active_cons"})account.put(key,number(user,key));
        JsonElement formats=user.get("allowed_output_formats");
        if(formats!=null&&formats.isJsonArray()){
            JsonArray list=formats.getAsJsonArray();
            for(JsonElement fmt:list)if(fmt.isJsonPrimitive())outputFormats.add(fmt.getAsString().toLowerCase(Locale.ROOT));
            if(list.contains(new JsonPrimitive("ts"))&&!list.contains(new JsonPrimitive("m3u8")))liveExt="ts";
        }
    }
    private SeriesRequests seriesRequests(){return series==null?new SeriesRequests():series;}
    private void rows(String action,Row consume)throws Exception{
        if(action.startsWith("get_series")){
            seriesRequests().fetch(api,action,r->{readRows(r,consume);return null;});
            return;
        }
        try(JsonReader r=request(action)){readRows(r,consume);}
    }
    private void readRows(JsonReader r,Row consume)throws Exception{
        boolean map=r.peek()==JsonToken.BEGIN_OBJECT;
        if(map)r.beginObject();else r.beginArray();
        while(r.hasNext()){
            if(map){
                String key=r.nextName();
                if(!key.matches("[0-9]+")){
                    if(Arrays.asList("data","results","movies","series","streams","categories").contains(key)&&r.peek()==JsonToken.BEGIN_ARRAY){
                        r.beginArray();
                        while(r.hasNext()){
                            JsonElement child=JsonParser.parseReader(r);
                            if(child.isJsonObject())consume.read(child.getAsJsonObject());
                        }
                        r.endArray();continue;
                    }
                    if(key.equals("error")||key.equals("user_info"))throw new Failure("format");
                    r.skipValue();continue;
                }
            }
            JsonElement item=JsonParser.parseReader(r);
            if(item.isJsonObject())consume.read(item.getAsJsonObject());
        }
        if(map)r.endObject();else r.endArray();
        if(r.peek()!=JsonToken.END_DOCUMENT)throw new Failure("format");
    }
    private String logo(String raw){
        if(raw.trim().matches("(?i)null|false|0|n/a|undefined|none|-|")||raw.contains(path)||raw.toLowerCase(Locale.ROOT).contains("password="))return "";
        try{
            URL url=new URL(new URL(base+"/"),raw);
            if(url.getUserInfo()==null&&(url.getProtocol().equals("https")||(allowHTTP&&url.getProtocol().equals("http"))))return url.toString();
        }catch(MalformedURLException ignored){}
        return "";
    }
    private RefreshRows previous;
    private void add(JsonObject row,String kind,Map<String,String> groups,JSONObject parent,String season,
                     JSONArray list,Map<String,String> urls,Set<String> seen)throws Exception{
        boolean show=kind.equals("series")&&parent==null;
        String id=text(row,parent!=null?"id":show?"series_id":"stream_id");
        if(parent!=null&&!id.matches("[0-9]+"))id=text(row,"episode_id");
        if(parent!=null&&!id.matches("[0-9]+"))id=text(row,"stream_id");
        if(parent==null&&!id.matches("[0-9]+"))id=text(row,"id");
        if(show&&!id.matches("[0-9]+"))id=text(row,"stream_id");
        if(!id.matches("[0-9]+"))return;
        String type=show?"show":kind.equals("movies")?"movie":kind;
        String key="xc-"+type+"-"+id;
        if(!seen.add(key))return;
        String group=text(row,"category_id"),name=text(row,"name");
        if(group.isEmpty()&&row.has("category_ids")&&row.get("category_ids").isJsonArray()){
            JsonArray ids=row.getAsJsonArray("category_ids");
            if(ids.size()>0&&ids.get(0).isJsonPrimitive())group=ids.get(0).getAsString();
        }
        if(name.isEmpty())name=text(row,"title");
        String cover=logo(text(row,show?"cover":"stream_icon"));
        if(cover.isEmpty())cover=logo(text(row,"stream_icon"));
        if(cover.isEmpty())cover=logo(text(row,"cover"));
        if(cover.isEmpty())cover=logo(text(row,"movie_image"));
        if(cover.isEmpty())cover=logo(text(row,"cover_big"));
        if(cover.isEmpty())cover=logo(text(row,"poster"));
        group=groups.getOrDefault(group,group.isEmpty()?"Other":"#"+group);
        JSONObject meta=new JSONObject();
        if(show)meta.put("seriesID",id);
        else{
            String ext=text(row,"container_extension").replaceFirst("^[.]+","");
            if(ext.isEmpty())ext=text(row,"extension").replaceFirst("^[.]+","");
            if(ext.isEmpty()&&row.has("info")&&row.get("info").isJsonObject())
                ext=text(row.getAsJsonObject("info"),"container_extension").replaceFirst("^[.]+","");
            if(!ext.matches("[A-Za-z0-9]{1,10}"))ext="";
            if(type.equals("live"))ext=liveExt;
            urls.put(key,base+"/"+type+path+id+(ext.isEmpty()?"":"."+ext));
        }
        if(parent!=null){
            String s=text(row,"season"),number=text(row,"episode_num");
            name=parent.getString("name")+" S"+(s.isEmpty()?season:s)+"E"+(number.isEmpty()?id:number)+" "+text(row,"title");
            group=parent.getString("group");
            meta.put("parentID",parent.getString("id"));
            if(row.has("info")&&row.get("info").isJsonObject())cover=logo(text(row.getAsJsonObject("info"),"movie_image"));
            if(cover.isEmpty())cover=parent.optString("logo");
        }
        for(String field:new String[]{"added","last_modified","year","cast","director","plot","releaseDate","epg_channel_id"}){
            String value=text(row,field);
            if(!value.isEmpty())meta.put(field.equals("epg_channel_id")?"tvg-id":field.equals("releaseDate")?"release":field,value.substring(0,Math.min(value.length(),1500)));
        }
        JSONObject entry=new JSONObject().put("id",key).put("name",name.isEmpty()?"#"+id:name).put("group",group)
            .put("logo",cover).put("kind",kind).put("meta",meta);
        list.put(previous==null?entry:previous.reuse(entry));
    }
    private final Set<String> incomplete=new HashSet<>();
    private void failed(String kind,String action,String why){
        incomplete.add(kind);
        warning=action+":"+why;
    }
    Set<String> missingKinds(){return Collections.unmodifiableSet(incomplete);}
    void retainIncomplete(JSONArray list,Map<String,String> urls,JSONArray old,Map<String,String> oldUrls)throws Exception{
        Set<String> seen=new HashSet<>();
        for(int i=0;i<list.length();i++)seen.add(list.getJSONObject(i).getString("id"));
        for(int i=0;i<old.length();i++){
            JSONObject row=old.getJSONObject(i);
            String key=row.getString("id");
            if(incomplete.contains(row.optString("kind"))&&seen.add(key)){
                list.put(row);
                if(oldUrls.containsKey(key))urls.put(key,oldUrls.get(key));
            }
        }
    }
    JSONArray catalogue(Map<String,String> urls,Progress progress)throws Exception{
        return catalogue(urls,progress,null,false);
    }
    JSONArray catalogue(Map<String,String> urls,Progress progress,RefreshRows old,boolean repairSeries)throws Exception{
        previous=old;
        authenticate();
        JSONArray list=new JSONArray();
        if(repairSeries)old.copyOtherSections(list,urls);
        Set<String> seen=new HashSet<>();
        for(String[] section:new String[][]{{"live","get_live_categories","get_live_streams"},{"movies","get_vod_categories","get_vod_streams"},{"series","get_series_categories","get_series"}}){
            String kind=section[0],action=section[2];
            if(repairSeries&&!kind.equals("series"))continue;
            int before=list.length();
            Map<String,String> groups=new LinkedHashMap<>();
            progress.stage(section[1]);
            try{rows(section[1],row->groups.put(text(row,"category_id"),text(row,"category_name")));}
            catch(Exception e){failed(kind,section[1],reason(e));}
            progress.stage(action);
            Set<String> populated=new HashSet<>();
            Row accept=row->{
                int count=list.length();
                add(row,kind,groups,null,"",list,urls,seen);
                if(list.length()>count){
                    populated.add(text(row,"category_id"));
                    if(row.has("category_ids")&&row.get("category_ids").isJsonArray())
                        for(JsonElement id:row.getAsJsonArray("category_ids"))if(id.isJsonPrimitive())populated.add(id.getAsString());
                }
            };
            boolean partial=false;
            try{rows(action,accept);}
            catch(Exception e){
                String why=reason(e);
                boolean seriesDns=kind.equals("series")&&why.equals("dns");
                if(groups.isEmpty()||!seriesDns&&!Arrays.asList("format","http404","http504","http500","http502","http503","timeout","network").contains(why)){
                    failed(kind,action,why);continue;
                }
                partial=true;
            }
            // Some panels return an empty, truncated or category-limited global reply.
            for(String category:groups.keySet()){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                if(!category.matches("[0-9]+")||(!partial&&populated.contains(category)))continue;
                progress.stage(action);
                try{rows(action+"&category_id="+category,accept);}
                catch(Exception e){
                    String why=reason(e);
                    failed(kind,action,why);
                    if(Arrays.asList("http401","http403","http429","dns","connect","tls","timeout").contains(why))break;
                }
            }
            if(list.length()==before&&!incomplete.contains(kind))failed(kind,action,"empty");
        }
        if(list.length()==0)throw new Failure(warning.isEmpty()?"empty":warning);
        return list;
    }
    String otherLive(String original)throws Exception{
        authenticate();
        if(original==null||!original.startsWith(base+"/live"+path))return null;
        String suffix=original.endsWith(".m3u8")?"ts":"m3u8";
        if(!outputFormats.contains(suffix))return null;
        return original.substring(0,original.lastIndexOf('.')+1)+suffix;
    }
    private final Set<String> outputFormats=new HashSet<>();
    String[] vod(String key)throws Exception{
        if(!key.matches("xc-movie-[0-9]+"))throw new Failure("format");
        String id=key.substring("xc-movie-".length());
        JsonObject data=object("get_vod_info&vod_id="+id);
        JsonObject movie=data.has("movie_data")&&data.get("movie_data").isJsonObject()?data.getAsJsonObject("movie_data"):new JsonObject();
        JsonObject info=data.has("info")&&data.get("info").isJsonObject()?data.getAsJsonObject("info"):new JsonObject();
        if(!text(movie,"stream_id").isEmpty()&&!id.equals(text(movie,"stream_id")))throw new Failure("format");
        String ext=text(movie,"container_extension").replaceFirst("^[.]+","");
        String url=ext.matches("[A-Za-z0-9]{1,10}")?base+"/movie"+path+id+"."+ext:"";
        String poster="";
        for(JsonObject row:new JsonObject[]{movie,info})
            for(String field:new String[]{"stream_icon","cover","movie_image","cover_big"})
                if(poster.isEmpty())poster=logo(text(row,field));
        return new String[]{url,poster};
    }
    JSONArray episodes(JSONObject parent,Map<String,String> urls)throws Exception{
        String id=parent.getJSONObject("meta").getString("seriesID");
        if(!id.matches("[0-9]+"))throw new Failure("format");
        JsonElement seasons=seriesRequests().fetch(api,"get_series_info&series_id="+id,r->{
            JsonElement value=JsonParser.parseReader(r);
            if(!value.isJsonObject())throw new Failure("format");
            return value.getAsJsonObject().get("episodes");
        });
        JsonObject groups=new JsonObject();
        if(seasons!=null&&seasons.isJsonObject())groups=seasons.getAsJsonObject();
        else if(seasons!=null&&seasons.isJsonArray()){
            int i=0;
            for(JsonElement season:seasons.getAsJsonArray())groups.add(String.valueOf(++i),season);
        }
        JSONArray list=new JSONArray();
        Set<String> seen=new HashSet<>();
        for(Map.Entry<String,JsonElement> season:groups.entrySet()){
            JsonArray entries=new JsonArray();
            if(season.getValue().isJsonArray())entries=season.getValue().getAsJsonArray();
            else if(season.getValue().isJsonObject()){
                JsonObject obj=season.getValue().getAsJsonObject();
                if(obj.has("id")||obj.has("episode_id"))entries.add(obj);
                else for(Map.Entry<String,JsonElement> pair:obj.entrySet())entries.add(pair.getValue());
            }
            for(JsonElement row:entries)if(row.isJsonObject())
                add(row.getAsJsonObject(),"series",Collections.emptyMap(),parent,season.getKey(),list,urls,seen);
        }
        if(list.length()==0)throw new Failure("empty");
        return list;
    }
}
