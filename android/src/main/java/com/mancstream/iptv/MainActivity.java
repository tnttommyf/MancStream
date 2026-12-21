package com.mancstream.iptv;

import android.app.*;
import android.content.*;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.widget.*;
import android.security.keystore.*;
import android.util.Base64;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import androidx.media3.common.*;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.*;

public class MainActivity extends androidx.fragment.app.FragmentActivity {
    WebView web;
    boolean destroyed;
    final okhttp3.OkHttpClient transport=new okhttp3.OkHttpClient.Builder()
        .connectTimeout(8,TimeUnit.SECONDS).readTimeout(15,TimeUnit.SECONDS)
        .build();
    private okhttp3.OkHttpClient mediaClient(){
        return MediaNetwork.client(transport,MediaNetwork.plainMedia(sources.optJSONObject(selected)));
    }
    private ExoPlayer createPlayer(boolean preview){
        androidx.media3.datasource.okhttp.OkHttpDataSource.Factory http=
            new androidx.media3.datasource.okhttp.OkHttpDataSource.Factory(mediaClient()).setUserAgent("MancStream/2.2.3 (Android)");
        androidx.media3.exoplayer.source.DefaultMediaSourceFactory media=
            new androidx.media3.exoplayer.source.DefaultMediaSourceFactory(http);
        media.setLoadErrorHandlingPolicy(new androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy(1));
        androidx.media3.exoplayer.DefaultRenderersFactory renderers=new androidx.media3.exoplayer.DefaultRenderersFactory(this)
            .setEnableDecoderFallback(true);
        androidx.media3.exoplayer.DefaultLoadControl buffering=new androidx.media3.exoplayer.DefaultLoadControl.Builder()
            .setBufferDurationsMs(5000,preview?10000:30000,1000,2500)
            .setTargetBufferBytes((preview?8:32)*1024*1024).build();
        return new ExoPlayer.Builder(this,renderers).setMediaSourceFactory(media).setLoadControl(buffering).build();
    }
    FrameLayout root;
    SharedPreferences prefs;
    JSONObject sources;
    String selected="";
    JSONArray items=new JSONArray();
    Map<String,String> streams=new HashMap<>();
    ExecutorService io=Executors.newSingleThreadExecutor();
    Handler handler=new Handler(Looper.getMainLooper());
    volatile int generation;
    int delivery;
    String stage="",reason="",warning="";
    JSONObject accountData=new JSONObject();
    ExoPlayer player;
    android.media.audiofx.LoudnessEnhancer booster;
    boolean mini;
    FrameLayout video;
    String current;
    long deadline,startedAt;
    final Runnable sleep=this::checkClock;
    void checkClock(){
        handler.removeCallbacks(sleep);
        if(deadline==0)return;
        long remaining=deadline-System.currentTimeMillis();
        if(remaining>0){handler.postDelayed(sleep,remaining);return;}
        setClock(0);stopVideo(false);
    }
    void setClock(long value){
        deadline=value;
        prefs.edit().putLong("sleepUntil",value).apply();
        js("window.sleepChange("+value+")");
        checkClock();
    }
    @Override protected void onResume(){super.onResume();checkClock();}
    void measure(boolean running){
        long now=android.os.SystemClock.elapsedRealtime();
        if(startedAt>0&&now>startedAt)js("window.listened("+JSONObject.quote(current)+","+(now-startedAt)/1000.0+","+System.currentTimeMillis()+")");
        startedAt=running?now:0;
    }

    SecretKey key() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(store.containsAlias("sources")) return (SecretKey)store.getKey("sources",null);
        KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder("sources",3).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
        return g.generateKey();
    }
    void seal(File file,byte[] bytes) throws Exception {
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,key());
        android.util.AtomicFile out=new android.util.AtomicFile(file);
        FileOutputStream f=out.startWrite();
        try { f.write(c.getIV()); f.write(c.doFinal(bytes)); out.finishWrite(f); }
        catch(Exception e){out.failWrite(f);throw e;}
    }
    byte[] read(File file) throws Exception {
        byte[] b=new android.util.AtomicFile(file).readFully();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,b,0,12));
        return c.doFinal(b,12,b.length-12);
    }
    File file(String id){return new File(getFilesDir(),id);}
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        prefs=getSharedPreferences("library",0);
        root=new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
        });
        setContentView(root);
        try {
            sources=file("vault").exists()?new JSONObject(new String(read(file("vault")),"UTF-8")):new JSONObject();
        }catch(Exception e){finish();return;}
        web=new WebView(this);
        root.addView(web);
        web.setWebChromeClient(new WebChromeClient());
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setSupportZoom(false);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
                android.net.Uri uri=request.getUrl();
                if("http".equals(uri.getScheme()))return new WebResourceResponse("text/plain",null,null);
                if(!"artwork.mancstream.invalid".equals(uri.getHost()))return null;
                if(uri.getLastPathSegment()==null)return new WebResourceResponse("image/jpeg",null,null);
                String address=posterAddresses.get(uri.getLastPathSegment());
                if(address!=null){
                    try{
                        okhttp3.Request image=new okhttp3.Request.Builder().url(address).build();
                        try(okhttp3.Response response=posterTransport.newCall(image).execute()){
                            if(response.isSuccessful()&&response.body()!=null){
                                String mime=response.header("Content-Type","image/jpeg").split(";")[0];
                                if(mime.startsWith("image/")&&!mime.contains("svg")){
                                    InputStream input=response.body().byteStream();
                                    ByteArrayOutputStream data=new ByteArrayOutputStream();
                                    byte[] buf=new byte[8192];
                                    for(int n;(n=input.read(buf))!=-1;){
                                        if(data.size()+n>5_000_000)throw new IOException();
                                        data.write(buf,0,n);
                                    }
                                    return new WebResourceResponse(mime,null,new ByteArrayInputStream(data.toByteArray()));
                                }
                            }
                        }
                    }catch(IOException|IllegalArgumentException ignored){}
                }
                return new WebResourceResponse("image/jpeg",null,null);
            }
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                root.removeView(view);view.destroy();destroyed=true;
                if(!isFinishing())recreate();
                return true;
            }
            public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
        });
        web.addJavascriptInterface(new Object(){
            @JavascriptInterface public void post(String message){
                runOnUiThread(()->{
                    try{command(new JSONObject(message));}catch(Exception e){publish(false,true);}
                });
            }
        },"Native");
        android.content.pm.PackageInfo engine=WebView.getCurrentWebViewPackage();
        boolean compat=engine==null||engine.versionName==null;
        if(!compat){
            try{compat=Integer.parseInt(engine.versionName.split("[.]")[0])<93;}
            catch(NumberFormatException ignored){compat=true;}
        }
        web.loadUrl("file:///android_asset/"+(compat?"compat.html":"index.html"));
    }
    void js(String s){if(!destroyed&&!isFinishing())web.evaluateJavascript(s,null);}
    private final Map<String,String> posterAddresses=new ConcurrentHashMap<>();
    private volatile okhttp3.OkHttpClient posterTransport;
    private String imageAddress(String url){
        if(!url.startsWith("http://")||!MediaNetwork.plainMedia(sources.optJSONObject(selected)))return url;
        String token=UUID.nameUUIDFromBytes(url.getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        posterAddresses.put(token,url);
        return "https://artwork.mancstream.invalid/"+token;
    }
    final Map<String,JSONObject> byId=new HashMap<>();
    void publish(boolean loading,boolean error){publish(loading,error,"",items);}
    void publish(boolean loading,boolean error,String parent,JSONArray payload){
        if(destroyed)return;
        if(!loading&&!error){
            byId.clear();
            for(int i=0;i<items.length();i++){
                JSONObject row=items.optJSONObject(i);
                byId.put(row.optString("id"),row);
            }
        }
        try{
            JSONArray list=new JSONArray();
            for(Iterator<String> it=sources.keys();it.hasNext();){
                String id=it.next();
                JSONObject entry=sources.getJSONObject(id);
                JSONObject summary=new JSONObject().put("kind",entry.optString("kind")).put("id",id).put("name",entry.getString("name"));
                if(isPreset(id))summary.put("address",entry.getString("value"));
                list.put(summary);
            }
            JSONObject state=new JSONObject().put("sources",list).put("selected",selected).put("parent",parent)
                .put("stage",stage).put("reason",reason).put("warning",warning).put("account",accountData)
                .put("loading",loading).put("error",error);
            int ticket=++delivery;
            web.evaluateJavascript("window.startBatch(JSON.parse("+JSONObject.quote(state.toString())+"))",v->{
                if(!loading&&!error)deliver(ticket,0,payload);
            });
        }catch(Exception ignored){js("window.batchFailure()");}
    }
    void deliver(int ticket,int offset,JSONArray payload){
        if(destroyed||ticket!=delivery)return;
        if(offset>=payload.length()){js("window.endBatch()");return;}
        JSONArray batch=new JSONArray();
        int end=Math.min(offset+250,payload.length());
        for(int i=offset;i<end;i++){
            JSONObject row=payload.optJSONObject(i);
            String logo=row.optString("logo");
            if(logo.startsWith("http://")){
                try{
                    JSONObject copy=new JSONObject(row, new String[]{"id","name","kind","group","meta"});
                    batch.put(copy.put("logo",imageAddress(logo)));
                }catch(JSONException e){batch.put(row);}
            }else batch.put(row);
        }
        web.evaluateJavascript("window.appendBatch(JSON.parse("+JSONObject.quote(batch.toString())+"))",v->deliver(ticket,end,payload));
    }
    void check(){
        String id=selected;
        JSONObject source=sources.optJSONObject(id);
        if(source==null)return;
        if(!"provider".equals(source.optString("kind"))){open(id);return;}
        io.execute(()->{
            String result="ok";
            try{new Xtream(source).authenticate();}catch(Exception e){result=Xtream.reason(e);}
            String status=result;
            runOnUiThread(()->js("window.connectionResult("+JSONObject.quote(id)+","+JSONObject.quote(status)+")"));
        });
    }
    final ExecutorService artwork=new ThreadPoolExecutor(3,3,10,TimeUnit.SECONDS,new ArrayBlockingQueue<>(64),new ThreadPoolExecutor.DiscardOldestPolicy());
    void artwork(JSONObject request)throws Exception{
        String title=request.getString("title"),key=request.getString("value");
        if(title.length()>160)return;
        JSONObject source=sources.optJSONObject(selected);
        String id=key.substring(key.indexOf('|')+1);
        if(!request.optBoolean("fallback")&&source!=null&&"provider".equals(source.optString("kind"))&&id.matches("xc-movie-[0-9]+")){
            artwork.execute(()->{
                String poster="";
                try{poster=new Xtream(source).vod(id)[1];}catch(Exception ignored){}
                String result=poster;
                runOnUiThread(()->{
                    if(sources.optJSONObject(selected)==source)js("window.androidPoster?.("+JSONObject.quote(key)+","+JSONObject.quote(imageAddress(result))+")");
                });
            });
            return;
        }
        String endpoint="https://itunes.apple.com/search?term="+android.net.Uri.encode(title)
            +"&country="+(request.optBoolean("de")?"DE":"GB")+"&entity="+(request.optBoolean("series")?"tvSeason":"movie")+"&limit=10";
        artwork.execute(()->{
            JSONArray results=new JSONArray();
            try{
                HttpURLConnection c=(HttpURLConnection)new URL(endpoint).openConnection();
                c.setConnectTimeout(4000);c.setReadTimeout(4000);
                try{
                    JSONArray rows=new JSONObject(new String(limited(c.getInputStream()),"UTF-8")).getJSONArray("results");
                    for(int i=0;i<rows.length();i++){
                        JSONObject entry=new JSONObject();
                        for(String field:new String[]{"artistName","trackName","releaseDate","artworkUrl100"})
                            entry.put(field,rows.getJSONObject(i).optString(field));
                        results.put(entry);
                    }
                }finally{c.disconnect();}
            }catch(Exception ignored){}
            runOnUiThread(()->{if(!isDestroyed())js("window.coverResult("+JSONObject.quote(key)+","+results+")");});
        });
    }
    File episodeFile(JSONObject source)throws Exception{
        String key=source.optString("id")+"|"+source.getString("value")+"|"+source.getString("user")+"|"+source.getString("pass");
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(key.getBytes("UTF-8"));
        return new File(getCacheDir(),"episodes-"+Base64.encodeToString(digest,Base64.URL_SAFE|Base64.NO_WRAP));
    }
    void cacheEpisodes(JSONObject source,JSONArray rows,Map<String,String> urls){
        try{
            JSONArray cache=new JSONArray();
            for(int i=0;i<rows.length();i++){
                JSONObject x=rows.getJSONObject(i);
                if(x.getJSONObject("meta").has("parentID"))
                    cache.put(new JSONObject().put("entry",x).put("url",urls.get(x.getString("id"))));
            }
            seal(episodeFile(source),cache.toString().getBytes("UTF-8"));
        }catch(Exception ignored){}
    }
    void restoreEpisodes(JSONObject source,JSONArray list,Map<String,String> urls){
        try{
            File file=episodeFile(source);
            if(!file.exists())return;
            HashSet<String> shows=new HashSet<>();
            for(int i=0;i<list.length();i++){
                JSONObject x=list.getJSONObject(i);
                if(x.getJSONObject("meta").has("seriesID"))shows.add(x.getString("id"));
            }
            JSONArray cache=new JSONArray(new String(read(file),"UTF-8"));
            for(int i=0;i<cache.length();i++){
                JSONObject row=cache.getJSONObject(i),x=row.getJSONObject("entry");
                if(shows.contains(x.getJSONObject("meta").getString("parentID"))){
                    list.put(x);
                    urls.put(x.getString("id"),row.getString("url"));
                }
            }
        }catch(Exception ignored){}
    }
    void expand(String key)throws Exception{
        JSONObject source=sources.optJSONObject(selected);
        if(source==null||!"provider".equals(source.optString("kind")))return;
        for(int i=0;i<items.length();i++){
            JSONObject parent=items.getJSONObject(i);
            if(!key.equals(parent.getString("id"))||!parent.getJSONObject("meta").has("seriesID"))continue;
            int token=++generation;
            stage="get_series_info";reason="";publish(true,false);
            io.execute(()->{
                try{
                    Map<String,String> urls=new HashMap<>();
                    JSONArray episodes=new Xtream(source).episodes(parent,urls);
                    runOnUiThread(()->{
                        if(token!=generation)return;
                        JSONArray next=new JSONArray();
                        for(int n=0;n<items.length();n++){
                            JSONObject row=items.optJSONObject(n);
                            if(key.equals(row.optJSONObject("meta").optString("parentID")))streams.remove(row.optString("id"));
                            else next.put(row);
                        }
                        items=next;
                        for(int n=0;n<episodes.length();n++){
                            JSONObject ep=episodes.optJSONObject(n);
                            if(!streams.containsKey(ep.optString("id")))items.put(ep);
                        }
                        streams.putAll(urls);publish(false,false,key,episodes);
                        Map<String,String> snapshot=new HashMap<>(streams);
                        io.execute(()->cacheEpisodes(source,next,snapshot));
                    });
                }catch(Exception e){runOnUiThread(()->{if(token==generation){reason=Xtream.reason(e);publish(false,true);}});}
            });
            return;
        }
    }
    void command(JSONObject o)throws Exception{
        String value=o.optString("value");
        switch(o.getString("op")){
            case "ready":
                try(InputStream input=getAssets().open("android-library.js")){js(new String(limited(input),"UTF-8"));}
                js("window.boot("+JSONObject.quote(prefs.getString("state","{}"))+")");
                setClock(prefs.getLong("sleepUntil",0));open(prefs.getString("selected",""));break;
            case "seek":if(player!=null)player.seekTo((long)(1000*o.getDouble("seconds")));break;
            case "sync":if(player!=null)player.setPlayWhenReady(value.equals("play"));break;
            case "save":prefs.edit().putString("state",value).apply();break;
            case "remind":
                if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0)
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},7);
                PendingIntent reminder=PendingIntent.getBroadcast(this,value.hashCode(),
                    new Intent(this,Reminder.class).putExtra("text",value),
                    PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
                getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,o.getLong("time"),reminder);
                break;
            case "guide":startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),2);break;
            case "file":startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),1);break;
            case "preset":savePreset(o);break;
            case "add":
                URL endpoint=new URL(value);
                if(endpoint.getUserInfo()!=null||endpoint.getHost().isEmpty()||
                    !("https".equals(endpoint.getProtocol())||("http".equals(endpoint.getProtocol())&&o.optBoolean("allowHTTP"))))
                    throw new IOException();
                add(UUID.randomUUID().toString(),o);break;
            case "delete":
                if(!sources.has(value))return;
                sources.remove(value);saveVault();file(value).delete();file("catalog-"+value).delete();
                open(value.equals(selected)?"":selected);break;
            case "open":open(value);break;
            case "update":open(value,true);break;
            case "accent":if(value.matches("[0-9a-fA-F]{6}"))accent=android.graphics.Color.parseColor("#"+value);break;
            case "cancelSleep":setClock(0);break;
            case "artwork":artwork(o);break;
            case "clear":
                web.clearCache(true);
                File[] files=getCacheDir().listFiles((folder,name)->name.startsWith("episodes-"));
                if(files!=null)for(File f:files)f.delete();
                break;
            case "check":check();break;
            case "episodes":expand(value);break;
            case "preview":preview(o.getJSONArray("ids"));break;
            case "extra":
                for(int i=0;i<items.length();i++){
                    JSONObject item=items.getJSONObject(i);
                    if(!value.equals(item.getString("id")))continue;
                    String address=item.getJSONObject("meta").optString(o.has("start")?"catchup-source":"trailer")
                        .replace("{utc}",Long.toString(o.optLong("start"))).replace("{duration}",Long.toString(o.optLong("duration")));
                    if(address.startsWith("https://")){
                        streams.put("extra",address);
                        play("extra",0,o.optBoolean("de"),o);
                    }
                    break;
                }
                break;
            case "play":if(streams.containsKey(value))play(value,o.optLong("position"),o.optBoolean("de"),o);break;
        }
    }
    boolean presetHost(URL url){
        return url.getHost().equalsIgnoreCase("kongskulltv909.org")||
            url.getHost().equalsIgnoreCase("guides85792.wd.business-cloud-8.ru");
    }
    boolean isPreset(String id){
        return id.equals("9BAE8631-3B8E-4B44-9722-2685A8430911")||id.equals("1A4B5AF1-7C22-47D0-9FF1-68C04A9B2A88");
    }
    void savePreset(JSONObject o)throws Exception{
        String id=o.getString("id"),address=o.getString("value");
        URL url=new URL(address);
        boolean plain=url.getProtocol().equals("http");
        if(!isPreset(id)||url.getHost().isEmpty()||url.getUserInfo()!=null||url.getQuery()!=null||url.getRef()!=null||
            !(url.getProtocol().equals("https")||(plain&&presetHost(url)&&o.optBoolean("allowHTTP"))))throw new IOException();
        JSONObject old=sources.optJSONObject(id);
        if(o.optString("user").isEmpty()&&o.optString("pass").isEmpty()&&old!=null&&address.equals(old.getString("value"))){
            o.put("user",old.getString("user")).put("pass",old.getString("pass"));
        }
        if(o.optString("name").isEmpty()||o.optString("user").isEmpty()||o.optString("pass").isEmpty())throw new IOException();
        o.put("kind","provider").put("allowHTTP",plain);
        JSONObject next=new JSONObject(sources.toString()).put(id,o);
        seal(file("vault"),next.toString().getBytes("UTF-8"));
        sources=next;
        if(old==null||!old.toString().equals(o.toString())){items=new JSONArray();streams.clear();}
        open(id,true);
    }
    void saveVault()throws Exception{seal(file("vault"),sources.toString().getBytes("UTF-8"));}
    void add(String id,JSONObject o)throws Exception{sources.put(id,o);saveVault();open(id,true);}
    byte[] limited(InputStream in)throws IOException{
        try(InputStream input=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];int n;
            while((n=input.read(buf))!=-1){
                if(out.size()+n>50000000)throw new IOException();
                out.write(buf,0,n);
            }
            return out.toByteArray();
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(result!=RESULT_OK||(request!=1&&request!=2)||data==null)return;
        io.execute(()->{
            try{
                if(request==2){
                    String xml=new String(limited(getContentResolver().openInputStream(data.getData())),"UTF-8");
                    runOnUiThread(()->js("window.importGuide("+JSONObject.quote(xml)+")"));
                    return;
                }
                String id=UUID.randomUUID().toString();
                seal(file(id),limited(getContentResolver().openInputStream(data.getData())));
                JSONObject o=new JSONObject().put("kind","file").put("name","M3U "+id.substring(0,5));
                runOnUiThread(()->{try{add(id,o);}catch(Exception e){publish(false,true);}});
            }catch(Exception e){runOnUiThread(()->publish(false,true));}
        });
    }
    void open(String requested){open(requested,false);}
    void open(String requested,boolean refresh){
        clearPreview();
        int token=++generation;
        String id=sources.has(requested)?requested:sources.length()>0?sources.keys().next():"";
        if(!selected.equals(id)){items=new JSONArray();streams.clear();byId.clear();posterAddresses.clear();}
        selected=id;
        posterTransport=mediaClient().newBuilder().callTimeout(8,TimeUnit.SECONDS).build();
        prefs.edit().putString("selected",id).apply();
        JSONObject source=sources.optJSONObject(id);
        boolean provider=source!=null&&"provider".equals(source.optString("kind"));
        stage=refresh?(provider?"auth":"import"):"restore";reason="";warning="";accountData=new JSONObject();
        publish(source!=null,false);
        if(source==null)return;
        io.execute(()->{
            try{
                if(token!=generation)return;
                Map<String,String> urls=new HashMap<>();
                File saved=file("catalog-"+id);
                if(!refresh){
                    if(!saved.exists())throw new Xtream.Failure("manual");
                    try(InputStream input=new android.util.AtomicFile(saved).openRead()){
                        CatalogFile cached=CatalogFile.read(input,key(),source);
                        if(cached!=null){
                            if(provider)restoreEpisodes(source,cached.rows,cached.urls);
                            runOnUiThread(()->{if(token==generation){
                                accountData=cached.account;warning=cached.warning;items=cached.rows;streams=cached.urls;publish(false,false);
                            }});
                            return;
                        }
                    }
                    JSONObject data=new JSONObject(new String(read(saved),"UTF-8"));
                    if(!data.getString("source").equals(source.toString()))throw new Xtream.Failure("manual");
                    JSONArray rows=data.getJSONArray("items");
                    JSONObject paths=data.getJSONObject("urls");
                    for(Iterator<String> it=paths.keys();it.hasNext();){String key=it.next();urls.put(key,paths.getString(key));}
                    if(provider)restoreEpisodes(source,rows,urls);
                    runOnUiThread(()->{if(token==generation){
                        accountData=data.optJSONObject("account");items=rows;streams=urls;publish(false,false);
                    }});
                    return;
                }
                Xtream client=provider?new Xtream(source):null;
                JSONArray list=provider?client.catalogue(urls,action->{
                    if(token!=generation)throw new CancellationException();
                    runOnUiThread(()->{if(token==generation&&!stage.equals(action)){stage=action;publish(true,false);}});
                }):load(source,id,urls);
                if(list.length()==0)throw new Xtream.Failure("empty");
                if(token!=generation)return;
                if(provider&&!client.warning.isEmpty()&&saved.exists()){
                    try(InputStream input=new android.util.AtomicFile(saved).openRead()){
                        CatalogFile cached=CatalogFile.read(input,key(),source);
                        if(cached==null)throw new Xtream.Failure(client.warning);
                        client.retainIncomplete(list,urls,cached.rows,cached.urls);
                    }
                }
                android.util.AtomicFile target=new android.util.AtomicFile(saved);
                FileOutputStream output=target.startWrite();
                try{
                    CatalogFile.write(output,key(),source,provider?client.account:new JSONObject(),provider?client.warning:"",list,urls);
                    if(token!=generation)throw new CancellationException();
                    target.finishWrite(output);
                }catch(Exception e){target.failWrite(output);throw e;}
                if(provider)restoreEpisodes(source,list,urls);
                runOnUiThread(()->{
                    if(token!=generation)return;
                    if(client!=null){accountData=client.account;warning=client.warning;}
                    items=list;streams=urls;publish(false,false);
                });
            }catch(Exception e){runOnUiThread(()->{if(token==generation){reason=Xtream.reason(e);publish(false,true);}});}
        });
    }
    JSONArray load(JSONObject o,String id,Map<String,String> urls)throws Exception{
        String kind=o.getString("kind"), address=o.optString("value");
        URL base=null;
        String body;
        if(kind.equals("file"))body=new String(read(file(id)),"UTF-8");
        else{
            base=new URL(address);
            if(kind.equals("direct"))body="#EXTINF:-1,"+o.getString("name")+"\n"+address;
            else{
                okhttp3.Request request=new okhttp3.Request.Builder().url(base).build();
                try(okhttp3.Response reply=MediaNetwork.client(transport,o.optBoolean("allowHTTP")).newCall(request).execute()){
                    if(!reply.isSuccessful()||reply.body()==null)throw new Xtream.Failure("http"+reply.code());
                    body=new String(limited(reply.body().byteStream()),"UTF-8");
                    base=reply.request().url().url();
                }

            }
        }
        return PlaylistRows.parse(body,base,o,urls);
    }
    ArrayList<ExoPlayer> previews=new ArrayList<>();
    FrameLayout deck;
    void clearPreview(){
        for(ExoPlayer preview:previews)preview.release();
        previews.clear();
        if(deck!=null)root.removeView(deck);
        deck=null;
        web.setLayoutParams(new FrameLayout.LayoutParams(-1,-1));
    }
    void preview(JSONArray ids)throws Exception{
        clearPreview();
        int count=ids.length();
        if(count!=1&&count!=2&&count!=4)return;
        int height=Math.min(root.getHeight()*36/100,root.getWidth()*9/16);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(-1,-1);
        lp.topMargin=height;
        web.setLayoutParams(lp);
        deck=new FrameLayout(this);
        root.addView(deck,new FrameLayout.LayoutParams(-1,height));
        GridLayout grid=new GridLayout(this);
        deck.addView(grid);
        int cols=count==1?1:2;
        grid.setColumnCount(cols);
        for(int i=0;i<count;i++){
            String id=ids.getString(i);
            if(!streams.containsKey(id))continue;
            ExoPlayer video=createPlayer(true);
            previews.add(video);
            PlayerView cell=new PlayerView(this);
            cell.setUseController(false);
            cell.setPlayer(video);
            cell.setOnClickListener(v->{clearPreview();js("window.expand("+JSONObject.quote(id)+")");});
            grid.addView(cell,(root.getWidth()-root.getPaddingLeft()-root.getPaddingRight())/cols,height/(count/cols));
            video.setVolume(i==0?1:0);
            video.setMediaItem(MediaItem.fromUri(streams.get(id)));
            video.prepare();video.play();
        }
        Button close=new Button(this);
        close.setText("×");
        close.setOnClickListener(v->clearPreview());
        deck.addView(close,new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.RIGHT));
    }
    void gestures(PlayerView view){
        GestureDetector detector=new GestureDetector(this,new GestureDetector.SimpleOnGestureListener(){
            float initialLight,initialVolume;
            @Override public boolean onDown(MotionEvent e){
                initialLight=getWindow().getAttributes().screenBrightness;
                if(initialLight<0)initialLight=.5f;
                initialVolume=player.getVolume();
                return true;
            }
            @Override public boolean onSingleTapConfirmed(MotionEvent e){
                if(view.isControllerFullyVisible())view.hideController();else view.showController();
                return true;
            }
            @Override public boolean onDoubleTap(MotionEvent e){
                if(player!=null)player.seekTo(Math.max(0,player.getCurrentPosition()+(e.getX()<view.getWidth()/2?-10000:10000)));
                view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);return true;
            }
            @Override public boolean onScroll(MotionEvent a,MotionEvent b,float dx,float dy){
                if(a==null||player==null)return false;
                if(Math.abs(a.getX()-b.getX())>Math.abs(a.getY()-b.getY()))return false;
                float shift=(a.getY()-b.getY())/view.getHeight();
                if(Math.abs(shift)<.04)return false;
                if(a.getX()<view.getWidth()/2){
                    WindowManager.LayoutParams w=getWindow().getAttributes();
                    w.screenBrightness=Math.max(.02f,Math.min(1,initialLight+shift));getWindow().setAttributes(w);
                }else player.setVolume(Math.max(0,Math.min(1,initialVolume+shift)));
                return true;
            }
            @Override public boolean onFling(MotionEvent a,MotionEvent b,float vx,float vy){
                if(a==null||Math.abs(vx)<Math.abs(vy)||Math.abs(b.getX()-a.getX())<view.getWidth()*.3)return false;
                if(stations.isEmpty()||a.getY()>view.getHeight()*.8||Math.abs(vx)<2*Math.abs(vy))return false;
                stepStation(vx<0?1:-1);
                return true;
            }
        });
        detector.setIsLongpressEnabled(false);
        view.setOnTouchListener((v,e)->detector.onTouchEvent(e));
    }
    com.google.android.gms.cast.framework.SessionManager castManager;
    boolean castRequested;
    final com.google.android.gms.cast.framework.SessionManagerListener<com.google.android.gms.cast.framework.CastSession> castListener =
        new com.google.android.gms.cast.framework.SessionManagerListener<com.google.android.gms.cast.framework.CastSession>(){
            public void onSessionStarted(com.google.android.gms.cast.framework.CastSession session,String id){castVideo(session);}
            public void onSessionResumed(com.google.android.gms.cast.framework.CastSession session,boolean suspended){castVideo(session);}
            public void onSessionStarting(com.google.android.gms.cast.framework.CastSession s){}
            public void onSessionStartFailed(com.google.android.gms.cast.framework.CastSession s,int error){}
            public void onSessionEnding(com.google.android.gms.cast.framework.CastSession s){}
            public void onSessionEnded(com.google.android.gms.cast.framework.CastSession s,int error){}
            public void onSessionResuming(com.google.android.gms.cast.framework.CastSession s,String id){}
            public void onSessionResumeFailed(com.google.android.gms.cast.framework.CastSession s,int error){}
            public void onSessionSuspended(com.google.android.gms.cast.framework.CastSession s,int error){}
        };
    void castVideo(com.google.android.gms.cast.framework.CastSession session){
        if(!castRequested||player==null||session.getRemoteMediaClient()==null)return;
        castRequested=false;
        String url=streams.get(current);
        if(url==null)return;
        com.google.android.gms.cast.MediaInfo info=new com.google.android.gms.cast.MediaInfo.Builder(url)
            .setContentType(url.contains(".m3u8")?"application/x-mpegURL":"video/mp4")
            .setStreamType(player.isCurrentMediaItemLive()?com.google.android.gms.cast.MediaInfo.STREAM_TYPE_LIVE:com.google.android.gms.cast.MediaInfo.STREAM_TYPE_BUFFERED)
            .build();
        session.getRemoteMediaClient().load(new com.google.android.gms.cast.MediaLoadRequestData.Builder()
            .setMediaInfo(info).setCurrentTime(player.getCurrentPosition()).setAutoplay(true).build());
        player.pause();
    }
    void requestCast(boolean de){
        new AlertDialog.Builder(this).setTitle("Google Cast")
            .setMessage(de?"Die vollständige Stream-Adresse kann Zugangsdaten enthalten. Nur an vertrauenswürdige Geräte senden.":"The full stream URL may contain credentials. Send only to trusted devices.")
            .setNegativeButton(android.R.string.cancel,null)
            .setPositiveButton(android.R.string.ok,(d,i)->{
                try{
                    if(castManager==null){
                        castManager=com.google.android.gms.cast.framework.CastContext.getSharedInstance(this).getSessionManager();
                        castManager.addSessionManagerListener(castListener,com.google.android.gms.cast.framework.CastSession.class);
                    }
                    castRequested=true;
                    if(castManager.getCurrentCastSession()!=null&&castManager.getCurrentCastSession().isConnected()){
                        castVideo(castManager.getCurrentCastSession());return;
                    }
                    androidx.mediarouter.app.MediaRouteButton route=new androidx.mediarouter.app.MediaRouteButton(this);
                    video.addView(route,new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.LEFT));
                    com.google.android.gms.cast.framework.CastButtonFactory.setUpMediaRouteButton(this,route);
                    route.showDialog();
                }catch(RuntimeException e){
                    castRequested=false;
                    Toast.makeText(this,de?"Cast nicht verfügbar":"Cast unavailable",Toast.LENGTH_SHORT).show();
                }
            }).show();
    }
    private final ArrayList<JSONObject> stations=new ArrayList<>();
    private int stationIndex, attempts, mediaGeneration;
    private long stableSince;
    private boolean playbackGerman;
    private static final long[] RETRY_MS={1000,2000,4000,8000,12000};
    private ListView stationPanel;
    private int accent=0xff2edfd4;
    private LinearLayout libraryPanel;
    private PlayerView surface;
    private Button clockButton;
    private boolean full;
    private final ArrayList<JSONObject> displayed=new ArrayList<>();
    private void updateTimer(){
        if(clockButton==null)return;
        long remaining=Math.max(0,(deadline-System.currentTimeMillis()+999)/1000);
        clockButton.setText(remaining==0?"☾":String.format(Locale.ROOT,"☾ %d:%02d",remaining/60,remaining%60));
    }
    private void layoutPlayer(){
        if(player==null||surface==null||clockButton==null)return;
        boolean pip=isInPictureInPictureMode();
        boolean split=!pip&&!full&&!mini&&libraryPanel!=null;
        int height=split?Math.min(video.getWidth()*9/16,video.getHeight()*42/100):-1;
        if(height==0)return;
        surface.setLayoutParams(new FrameLayout.LayoutParams(-1,height,Gravity.TOP));
        if(libraryPanel!=null){
            FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(split?-1:Math.min(dp(350),video.getWidth()*3/4),-1,Gravity.RIGHT);
            params.topMargin=split?height:dp(52);
            libraryPanel.setLayoutParams(params);
            libraryPanel.setVisibility(split?View.VISIBLE:View.GONE);
        }
        clockButton.setVisibility(pip?View.GONE:View.VISIBLE);
    }
    @Override public void onPictureInPictureModeChanged(boolean pip,android.content.res.Configuration config){
        super.onPictureInPictureModeChanged(pip,config);
        layoutPlayer();
    }
    private final android.util.LruCache<String,android.graphics.Bitmap> logos=new android.util.LruCache<>(64);
    private void loadStationIcon(ImageView icon,String address){
        icon.setScaleType(ImageView.ScaleType.FIT_CENTER);
        icon.setTag(address);
        icon.setImageResource(getApplicationInfo().icon);
        if(!address.startsWith("https://")&&!address.startsWith("http://"))return;
        android.graphics.Bitmap cached=logos.get(address);
        if(cached!=null){icon.setImageBitmap(cached);return;}
        okhttp3.OkHttpClient images=mediaClient().newBuilder().callTimeout(5,TimeUnit.SECONDS).build();
        artwork.execute(()->{
            try{
                okhttp3.Request request=new okhttp3.Request.Builder().url(address).build();
                try(okhttp3.Response response=images.newCall(request).execute()){
                    if(!response.isSuccessful()||response.body()==null)return;
                    InputStream in=response.body().byteStream();
                    ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                    byte[] buf=new byte[8192];
                    for(int n;(n=in.read(buf))!=-1;){
                        if(bytes.size()+n>2097152)return;
                        bytes.write(buf,0,n);
                    }
                    byte[] data=bytes.toByteArray();
                    android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();
                    options.inJustDecodeBounds=true;
                    android.graphics.BitmapFactory.decodeByteArray(data,0,data.length,options);
                    options.inJustDecodeBounds=false;options.inSampleSize=1;
                    while(Math.max(options.outWidth,options.outHeight)/options.inSampleSize>192)options.inSampleSize*=2;
                    android.graphics.Bitmap image=android.graphics.BitmapFactory.decodeByteArray(data,0,data.length,options);
                    if(image!=null){logos.put(address,image);runOnUiThread(()->{if(address.equals(icon.getTag()))icon.setImageBitmap(image);});}
                }
            }catch(IOException|IllegalArgumentException ignored){}
        });
    }
    private LinearLayout stationNotice;
    private TextView stationName;
    private ImageView stationLogo;
    private LinearLayout loadingBox;
    private TextView loadingText;
    private int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);}
    private void prepareStations(String id){
        stations.clear();
        stationIndex=0;
        JSONObject currentRow=byId.get(id);
        if(currentRow==null||!"live".equals(currentRow.optString("kind")))return;
        String group=currentRow.optString("group");
        for(int i=0;i<items.length();i++){
            JSONObject row=items.optJSONObject(i);
            if(!"live".equals(row.optString("kind"))||!group.equals(row.optString("group")))continue;
            if(id.equals(row.optString("id")))stationIndex=stations.size();
            stations.add(row);
        }
    }
    private void stepStation(int step){
        if(!stations.isEmpty())tune(stationIndex<0?(step>0?0:stations.size()-1):(stationIndex+step+stations.size())%stations.size());
    }
    private void tune(int index){
        if(player==null||index<0||index>=stations.size())return;
        if(full)libraryPanel.setVisibility(View.GONE);
        String id=stations.get(index).optString("id");
        if(id.equals(current)||!streams.containsKey(id))return;
        report(false);
        mediaGeneration++;
        stableSince=0;attempts=0;alternateTried=false;bufferingAt=0;
        player.stop();
        player.clearMediaItems();
        current=id;
        stationIndex=index;
        stationPanel.invalidateViews();
        player.setMediaItem(MediaItem.fromUri(streams.get(id)));
        player.prepare();
        player.play();
        announceStation();
        video.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
    }
    private void announceStation(){
        if(stations.isEmpty()||stationNotice==null||stationIndex<0)return;
        final int generation=mediaGeneration;
        JSONObject station=stations.get(stationIndex);
        String name=station.optString("name");
        stationName.setText(name);
        stationLogo.setImageDrawable(null);
        stationNotice.setVisibility(View.VISIBLE);
        web.evaluateJavascript("window.tuned("+JSONObject.quote(current)+")",raw->{
            if(mediaGeneration!=generation)return;
            try{
                String programme=new JSONArray("["+raw+"]").optString(0,"");
                if(!programme.isEmpty())stationName.setText(name+"\n"+programme);
            }catch(Exception ignored){}
        });
        loadStationIcon(stationLogo,station.optString("logo"));
        handler.postDelayed(()->{if(mediaGeneration==generation)stationNotice.setVisibility(View.GONE);},3200);
    }
    private void toggleStations(){
        if(libraryPanel==null)return;
        if(!full){full=true;layoutPlayer();return;}
        if(libraryPanel.getVisibility()==View.VISIBLE){libraryPanel.setVisibility(View.GONE);return;}
        libraryPanel.setVisibility(View.VISIBLE);
        stationPanel.setSelection(Math.max(0,displayed.indexOf(byId.get(current))));
        stationPanel.invalidateViews();
    }
    private void installControls(boolean de,JSONArray stars){
        loadingBox=new LinearLayout(this);
        loadingBox.setGravity(Gravity.CENTER);
        loadingBox.setBackgroundColor(0xcc000000);
        loadingText=new TextView(this);
        loadingText.setPadding(dp(8),dp(8),dp(8),dp(8));
        loadingText.setText(de?"Stream wird geladen …":"Loading stream …");
        loadingBox.addView(new ProgressBar(this),dp(32),dp(32));
        loadingBox.addView(loadingText);
        video.addView(loadingBox,new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));
        if(stations.isEmpty())return;
        LinearLayout bar=new LinearLayout(this);
        String[] labels=de?new String[]{"Vorheriger Sender","Senderliste","Nächster Sender"}:new String[]{"Previous channel","Channels","Next channel"};
        for(int i=0;i<3;i++){
            int delta=i-1;
            Button b=new Button(this);
            b.setText(new String[]{"❮","☰","❯"}[i]);
            b.setContentDescription(labels[i]);
            b.setOnClickListener(v->{if(delta==0)toggleStations();else stepStation(delta);});
            bar.addView(b,dp(48),dp(48));
        }
        video.addView(bar,new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.CENTER_HORIZONTAL));
        stationNotice=new LinearLayout(this);
        stationNotice.setGravity(Gravity.CENTER_VERTICAL);
        stationNotice.setBackgroundColor(0xe0000000);
        stationLogo=new ImageView(this);
        stationName=new TextView(this);
        stationName.setMaxLines(3);
        stationName.setPadding(dp(8),dp(6),dp(8),dp(6));
        stationNotice.addView(stationLogo,dp(56),dp(48));
        stationNotice.addView(stationName);
        FrameLayout.LayoutParams info=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.LEFT);
        info.topMargin=dp(55);
        video.addView(stationNotice,info);
        libraryPanel=new LinearLayout(this);
        libraryPanel.setOrientation(LinearLayout.VERTICAL);
        libraryPanel.setBackgroundColor(0xf2090b10);
        LinearLayout filters=new LinearLayout(this);
        EditText search=new EditText(this);
        search.setSingleLine();search.setHint(de?"Suche":"Search");search.setHintTextColor(0xffcccccc);search.setTextColor(0xffffffff);
        filters.addView(search,new LinearLayout.LayoutParams(0,-2,1));
        Button groups=new Button(this);groups.setText("☰");filters.addView(groups);
        Button favourites=new Button(this);favourites.setText("★");favourites.setTextColor(accent);filters.addView(favourites);
        libraryPanel.addView(filters);
        stationPanel=new ListView(this);
        libraryPanel.addView(stationPanel,new LinearLayout.LayoutParams(-1,0,1));
        displayed.clear();displayed.addAll(stations);
        stationPanel.setAdapter(new BaseAdapter(){
            public int getCount(){return displayed.size();}
            public Object getItem(int i){return displayed.get(i);}
            public long getItemId(int i){return i;}
            public View getView(int i,View recycled,ViewGroup parent){
                LinearLayout row=(LinearLayout)recycled;
                if(row==null){
                    row=new LinearLayout(MainActivity.this);row.setGravity(Gravity.CENTER_VERTICAL);
                    row.addView(new ImageView(MainActivity.this),dp(48),dp(36));
                    row.addView(new TextView(MainActivity.this));
                }
                JSONObject entry=displayed.get(i);
                boolean active=current.equals(entry.optString("id"));
                loadStationIcon((ImageView)row.getChildAt(0),entry.optString("logo"));
                TextView text=(TextView)row.getChildAt(1);
                text.setText((active?"▶  ":"")+entry.optString("name"));
                text.setTextColor(active?accent:0xffffffff);
                row.setBackgroundColor(active?(accent&0xffffff)|0x33000000:0);
                text.setPadding(dp(12),dp(14),dp(8),dp(14));
                return row;
            }
        });
        Runnable filter=()->{
            String term=search.getText().toString().toLowerCase(Locale.ROOT);
            displayed.clear();
            for(JSONObject row:stations)if(row.optString("name").toLowerCase(Locale.ROOT).contains(term))displayed.add(row);
            ((BaseAdapter)stationPanel.getAdapter()).notifyDataSetChanged();
        };
        search.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){filter.run();}
        });
        groups.setOnClickListener(v->{
            PopupMenu popup=new PopupMenu(this,v);
            Set<String> names=new TreeSet<>();
            for(JSONObject row:byId.values())if("live".equals(row.optString("kind")))names.add(row.optString("group"));
            ArrayList<String> options=new ArrayList<>(names);options.add(0,null);
            for(String name:options)popup.getMenu().add(name==null?(de?"Alle":"All"):name).setOnMenuItemClickListener(m->{
                stations.clear();
                for(int i=0;i<items.length();i++){
                    JSONObject row=items.optJSONObject(i);
                    if("live".equals(row.optString("kind"))&&(name==null||name.equals(row.optString("group"))))stations.add(row);
                }
                stationIndex=stations.indexOf(byId.get(current));filter.run();return true;
            });
            popup.show();
        });
        favourites.setOnClickListener(v->{
            if(stars==null||stars.length()==0)return;
            stations.clear();
            for(int i=0;i<stars.length();i++)if(byId.containsKey(stars.optString(i)))stations.add(byId.get(stars.optString(i)));
            stationIndex=stations.indexOf(byId.get(current));filter.run();
        });
        stationPanel.setOnItemClickListener((parent,cell,i,key)->{tune(stations.indexOf(displayed.get(i)));stationPanel.invalidateViews();});
        video.addView(libraryPanel);
        announceStation();
    }
    boolean alternateTried;
    long bufferingAt;
    private void recover(PlaybackException error,boolean de){
        if(player==null)return;
        String network=error==null?"network":Xtream.reason(error);
        int status=0;
        for(Throwable e=error;e!=null;e=e.getCause()){
            if(e instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)
                status=((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)e).responseCode;
            if(e instanceof androidx.media3.datasource.HttpDataSource.CleartextNotPermittedException)network="cleartext";
        }
        boolean permanent=status==401||status==403||status==404||"cleartext".equals(network)||"tls".equals(network);
        JSONObject provider=sources.optJSONObject(selected);
        if(!alternateTried&&provider!=null&&"provider".equals(provider.optString("kind"))&&
           status!=401&&status!=403&&(network.equals("network")||network.equals("dns"))&&current.startsWith("xc-")){
            alternateTried=true;
            String id=current,old=streams.get(id);
            JSONObject row=byId.get(id);
            JSONObject parent=row==null?null:byId.get(row.optJSONObject("meta").optString("parentID"));
            int ticket=mediaGeneration;
            long position=player.getCurrentPosition();
            loadingBox.setVisibility(View.VISIBLE);
            io.execute(()->{
                String url=null;
                try{
                    Xtream client=new Xtream(provider);
                    if(id.startsWith("xc-movie-"))url=client.vod(id)[0];
                    else if(parent!=null){
                        Map<String,String> refreshed=new HashMap<>();
                        client.episodes(parent,refreshed);url=refreshed.get(id);
                    }else if(id.startsWith("xc-live-"))url=client.otherLive(old);
                }catch(Exception ignored){}
                String next=url;
                runOnUiThread(()->{
                    if(player==null||ticket!=mediaGeneration||destroyed)return;
                    if(next==null||next.isEmpty()||next.equals(old)){recover(error,de);return;}
                    player.stop();player.setMediaItem(MediaItem.fromUri(next));
                    if(position>0&&!id.startsWith("xc-live-"))player.seekTo(position);
                    player.prepare();player.play();
                });
            });
            return;
        }
        android.util.Log.w("MancStream","playback code="+(error==null?0:error.errorCode)+" http="+status+" attempt="+attempts);
        if(!permanent&&attempts<RETRY_MS.length){
            long delay=RETRY_MS[attempts++];
            int token=mediaGeneration;
            loadingBox.setVisibility(View.VISIBLE);
            loadingText.setText(de?"Verbindung wird wiederhergestellt …":"Reconnecting …");
            handler.postDelayed(()->{
                if(player==null||token!=mediaGeneration||player.isPlaying()||player.getPlaybackState()==Player.STATE_READY)return;
                if(deadline>0&&deadline<=System.currentTimeMillis()){checkClock();return;}
                if(player.getPlaybackState()==Player.STATE_ENDED)player.seekToDefaultPosition();
                player.prepare();player.play();
            },delay);
            return;
        }
        String reason=de?"Stream nicht verfügbar":"Stream unavailable";
        if(error!=null)switch(error.errorCode){
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT:reason=de?"Zeitüberschreitung beim Stream":"Stream timed out";break;
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED:reason=de?"Verbindung zum Anbieter fehlgeschlagen":"Could not reach provider";break;
            case PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS:reason=de?"Anbieter hat den Stream abgelehnt":"Provider rejected the stream";break;
            case PlaybackException.ERROR_CODE_DECODING_FAILED:reason=de?"Videoformat nicht unterstützt":"Unsupported video format";break;
        }
        if("dns".equals(network))reason=de?"Stream-Host konnte nicht aufgelöst werden (DNS).":"Stream host DNS lookup failed.";
        else if("cleartext".equals(network))reason=de?"Android blockiert HTTP am Streamziel. HTTPS verwenden.":"Android blocked HTTP at the stream destination. Use HTTPS.";
        else if("tls".equals(network))reason=de?"Zertifikat oder TLS-Verbindung ungültig.":"TLS or certificate error.";
        else if(status!=0)reason+=" (HTTP "+status+")";
        else if(error!=null)reason+=" · "+error.getErrorCodeName();
        Toast.makeText(this,reason,Toast.LENGTH_LONG).show();
        if(stations.isEmpty())stopVideo(false);
        else loadingBox.setVisibility(View.GONE);
    }
    void play(String id,long seconds,boolean de,JSONObject opts){
        playbackGerman=de;
        clearPreview();
        stopVideo(false);
        current=id;
        mediaGeneration++;
        stableSince=0;attempts=0;alternateTried=false;bufferingAt=0;
        prepareStations(id);
        JSONArray stars=opts.optJSONArray("favourites");
        if(stars!=null&&!stations.isEmpty()){
            ArrayList<JSONObject> ordered=new ArrayList<>();
            int found=-1;
            for(int i=0;i<stars.length();i++){
                JSONObject row=byId.get(stars.optString(i));
                if(row==null)continue;
                if(id.equals(row.optString("id")))found=ordered.size();
                ordered.add(row);
            }
            if(found>=0){stations.clear();stations.addAll(ordered);stationIndex=found;}
        }
        mini=false;
        // Playback starts in the visible Activity. AudioService promotes itself in onStartCommand.
        // Avoid a foreground-start deadline racing decoder setup or a rapid stop.
        try{startService(new Intent(this,AudioService.class));}catch(IllegalStateException|SecurityException ignored){}
        video=new FrameLayout(this);
        root.addView(video);
        video.setBackgroundColor(0xff000000);
        PlayerView view=new PlayerView(this);
        video.addView(view);
        player=createPlayer(false);
        player.setAudioAttributes(androidx.media3.common.AudioAttributes.DEFAULT,true);
        view.setPlayer(player);
        gestures(view);
        surface=view;full=stations.isEmpty();
        installControls(de,stars);
        clockButton=new Button(this);clockButton.setTextColor(accent);
        video.addView(clockButton,new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.LEFT));
        updateTimer();
        clockButton.setOnClickListener(v->{
            PopupMenu popup=new PopupMenu(this,v);
            for(int mins:new int[]{0,30,60,90,120})popup.getMenu().add(mins==0?(de?"Aus":"Off"):mins+" min").setOnMenuItemClickListener(m->{
                setClock(mins==0?0:System.currentTimeMillis()+mins*60000L);updateTimer();return true;
            });
            popup.show();
        });
        if(libraryPanel!=null){
            Button expand=new Button(this);
            expand.setText("⛶");
            FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(dp(48),dp(44),Gravity.TOP|Gravity.RIGHT);
            params.topMargin=dp(52);video.addView(expand,params);
            expand.setOnClickListener(v->{full=!full;layoutPlayer();expand.setText(full?"×":"⛶");});
        }
        video.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{if(r-l!=or-ol||b-t!=ob-ot)layoutPlayer();});
        video.post(this::layoutPlayer);
        view.setShowSubtitleButton(true);
        view.setShowNextButton(false);view.setShowPreviousButton(false);
        Button menu=new Button(this);menu.setText("⚙");
        video.addView(menu,new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.RIGHT));
        menu.setOnClickListener(v->{
            PopupMenu popup=new PopupMenu(this,v);
            for(float rate:new float[]{.5f,.75f,1,1.25f,1.5f,1.75f,2})popup.getMenu().add(rate+"×").setOnMenuItemClickListener(m->{player.setPlaybackSpeed(rate);return true;});
            for(int minutes:new int[]{0,15,30,45,60,90,120})popup.getMenu().add("☾ "+minutes+" min").setOnMenuItemClickListener(m->{
                setClock(minutes==0?0:System.currentTimeMillis()+minutes*60000L);return true;});
            if(!stations.isEmpty())popup.getMenu().add(de?"Senderliste":"Channels").setOnMenuItemClickListener(m->{toggleStations();return true;});
            for(String key:new String[]{"intro","recap"})if(opts.optLong(key)>0)
                popup.getMenu().add((de?"Überspringen · ":"Skip ")+key).setOnMenuItemClickListener(m->{player.seekTo(opts.optLong(key)*1000);return true;});
            for(int mode:new int[]{0,3,4})popup.getMenu().add(mode==0?"Fit":mode==3?"Stretch":"Zoom").setOnMenuItemClickListener(m->{view.setResizeMode(mode);return true;});
            popup.getMenu().add("🔒").setOnMenuItemClickListener(m->{
                Button lock=new Button(this);
                lock.setText("🔓");lock.setBackgroundColor(0x11000000);lock.setGravity(Gravity.TOP|Gravity.RIGHT);
                video.addView(lock);lock.setOnClickListener(v2->video.removeView(lock));return true;});
            if(opts.optBoolean("next"))popup.getMenu().add(de?"Nächste Folge":"Next episode").setOnMenuItemClickListener(m->{
                stopVideo(false);js("window.nextEpisode("+JSONObject.quote(id)+")");return true;});
            popup.getMenu().add("Mini").setOnMenuItemClickListener(m->{
                mini=!mini;
                int width=mini?(int)(root.getWidth()*.72):-1;
                video.setLayoutParams(new FrameLayout.LayoutParams(width,mini?width*9/16:-1,Gravity.TOP|Gravity.RIGHT));return true;});
            popup.getMenu().add("Volume +3 dB").setOnMenuItemClickListener(m->{
                try{
                    if(booster==null&&player.getAudioSessionId()>0){
                        booster=new android.media.audiofx.LoudnessEnhancer(player.getAudioSessionId());
                        booster.setTargetGain(300);
                    }
                    if(booster!=null)booster.setEnabled(!booster.getEnabled());
                }catch(RuntimeException e){Toast.makeText(this,de?"Nicht unterstützt":"Not supported",Toast.LENGTH_SHORT).show();}
                return true;});
            popup.getMenu().add("Google Cast").setOnMenuItemClickListener(m->{requestCast(de);return true;});
            popup.getMenu().add("PiP").setOnMenuItemClickListener(m->{pip();return true;});
            popup.getMenu().add(de?"Schliessen":"Close").setOnMenuItemClickListener(m->{stopVideo(false);return true;});
            popup.show();
        });
        final ExoPlayer owner=player;
        player.addListener(new Player.Listener(){
            @Override public void onIsPlayingChanged(boolean running){if(player==owner){stableSince=running?SystemClock.elapsedRealtime():0;measure(running);}}
            public void onPlaybackStateChanged(int state){
                if(player!=owner)return;
                bufferingAt=state==Player.STATE_BUFFERING?SystemClock.elapsedRealtime():0;
                loadingBox.setVisibility(state==Player.STATE_BUFFERING?View.VISIBLE:View.GONE);
                if(state==Player.STATE_READY){
                    loadingText.setText(de?"Stream wird geladen …":"Loading stream …");
                }
                if(state==Player.STATE_ENDED){
                    if(deadline>0&&deadline<=System.currentTimeMillis()){checkClock();return;}
                    if(stations.isEmpty())stopVideo(true);
                    else recover(null,de);
                }
            }
            public void onPlayerError(PlaybackException error){if(player==owner)recover(error,de);}
        });
        player.setMediaItem(MediaItem.fromUri(streams.get(id)));
        if(seconds>0)player.seekTo(seconds*1000);
        player.prepare();player.play();handler.postDelayed(tick,1000);
    }
    int ticks;
    final Runnable tick=new Runnable(){public void run(){
        if(player==null)return;
        updateTimer();
        if(bufferingAt>0&&SystemClock.elapsedRealtime()-bufferingAt>30000){
            bufferingAt=0;player.stop();
            recover(null,playbackGerman);
        }
        if(player.getPlaybackState()==Player.STATE_READY)
            js("window.sample("+player.getCurrentPosition()/1000.0+","+player.getPlayWhenReady()+")");
        if(stableSince>0&&SystemClock.elapsedRealtime()-stableSince>=60000)attempts=0;
        if(player.isPlaying()&&++ticks%5==0)report(false);
        handler.postDelayed(this,1000);
    }};
    void report(boolean ended){
        measure(!ended&&player.isPlaying());
        js("window.progress("+JSONObject.quote(current)+","+player.getCurrentPosition()/1000+","+Math.max(0,player.getDuration()/1000)+","+ended+")");
    }
    void stopVideo(boolean end){
        handler.removeCallbacks(tick);measure(false);
        mediaGeneration++;stations.clear();displayed.clear();stationPanel=null;stationNotice=null;libraryPanel=null;surface=null;clockButton=null;
        castRequested=false;
        if(booster!=null){booster.release();booster=null;}
        if(player!=null){stopService(new Intent(this,AudioService.class));report(end);measure(false);ExoPlayer previous=player;player=null;previous.release();root.removeView(video);js("window.playbackClosed()");}
    }
    void pip(){
        if(!destroyed&&!isFinishing()&&player!=null&&getPackageManager().hasSystemFeature("android.software.picture_in_picture"))
            try{enterPictureInPictureMode(new PictureInPictureParams.Builder().build());}catch(IllegalStateException|IllegalArgumentException|SecurityException ignored){}
    }
    @Override protected void onUserLeaveHint(){super.onUserLeaveHint();pip();}
    @Override public void onBackPressed(){if(full&&libraryPanel!=null){full=false;layoutPlayer();return;}if(player!=null)stopVideo(false);else js("window.backPage()");}
    @Override protected void onDestroy(){destroyed=true;handler.removeCallbacksAndMessages(null);if(castManager!=null)castManager.removeSessionManagerListener(castListener,com.google.android.gms.cast.framework.CastSession.class);clearPreview();stopVideo(false);generation++;io.shutdownNow();artwork.shutdownNow();transport.dispatcher().cancelAll();transport.connectionPool().evictAll();if(web.getParent()!=null){root.removeView(web);web.destroy();}super.onDestroy();}
}
