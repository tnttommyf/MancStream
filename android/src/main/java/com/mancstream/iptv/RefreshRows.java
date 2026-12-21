package com.mancstream.iptv;

import java.util.*;
import org.json.*;

/** References to the last published catalogue. Never edit its rows in place. */
final class RefreshRows {
    final JSONArray rows;
    final Map<String,String> urls;
    final Map<String,JSONObject> index=new HashMap<>();
    boolean live,movies;
    RefreshRows(JSONArray rows,Map<String,String> urls){
        this.rows=rows;
        this.urls=urls;
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.optJSONObject(i);
            if(row==null||row.optJSONObject("meta")==null||row.optJSONObject("meta").has("parentID"))continue;
            index.put(row.optString("id"),row);
            live|="live".equals(row.optString("kind"));
            movies|="movies".equals(row.optString("kind"));
        }
    }
    JSONObject reuse(JSONObject row){
        JSONObject old=index.get(row.optString("id"));
        if(old==null||!sameFields(old,row,"meta")||!sameFields(old.optJSONObject("meta"),row.optJSONObject("meta"),null))return row;
        return old;
    }
    private static boolean sameFields(JSONObject a,JSONObject b,String except){
        if(a==null||b==null||a.length()!=b.length())return false;
        for(Iterator<String> it=b.keys();it.hasNext();){
            String key=it.next();
            if(!key.equals(except)&&(!a.has(key)||!Objects.equals(a.opt(key),b.opt(key))))return false;
        }
        return true;
    }
    void copyOtherSections(JSONArray target,Map<String,String> paths)throws JSONException{
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            if("series".equals(row.optString("kind")))continue;
            String id=row.getString("id");
            target.put(row);paths.put(id,urls.get(id));
        }
    }
    // A partial reply can add titles but must never replace or drop existing ones.
    JSONArray preserve(JSONArray incoming,Map<String,String> paths)throws JSONException{
        JSONArray merged=new JSONArray();
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            if(row.getJSONObject("meta").has("parentID"))continue;
            String id=row.getString("id");
            merged.put(row);
            if(urls.containsKey(id))paths.put(id,urls.get(id));
        }
        for(int i=0;i<incoming.length();i++){
            JSONObject row=incoming.getJSONObject(i);
            if(!index.containsKey(row.getString("id")))merged.put(row);
        }
        return merged;
    }
}
