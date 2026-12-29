package com.mancstream.iptv;

import android.app.*;
import static com.mancstream.iptv.PlayerPanel.*;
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
            new androidx.media3.datasource.okhttp.OkHttpDataSource.Factory(mediaClient()).setUserAgent("MancStream/2.2.4 (Android)");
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
    volatile int delivery;
    int repairToken=-1;
    volatile int refreshToken=-1;
    private String deferredSeries;
    private void finishRefresh(int token){
        if(refreshToken!=token||token!=generation||destroyed)return;
        refreshToken=-1;
        String pending=deferredSeries;deferredSeries=null;
        if(pending!=null)handler.post(()->{
            if(token!=generation||destroyed)return;
            try{expand(pending);}catch(Exception e){reason=Xtream.reason(e);publish(false,true);}
        });
    }
    final ExecutorService batches=Executors.newSingleThreadExecutor();
    void repairAfterDelivery(int token){
        if(!destroyed&&generation==token&&repairToken==token){
            repairToken=-1;
            open(selected,true);
        }
    }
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
    private boolean sharingVideoAudio;
    private void shareVideoAudio(boolean enabled){
        if(player==null || sharingVideoAudio==enabled)return;
        sharingVideoAudio=enabled;
        // A competing app's focus request must not pause the floating video.
        player.setAudioAttributes(androidx.media3.common.AudioAttributes.DEFAULT,!enabled);
    }
    @Override protected void onResume(){
        super.onResume();checkClock();
        if(!isInPictureInPictureMode())shareVideoAudio(false);
        refreshVideoPolicy();
    }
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
        return registerImage(url);
    }
    private String registerImage(String url){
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
        }catch(Exception ignored){finishRefresh(generation);js("window.batchFailure()");}
    }
    void deliver(int ticket,int offset,JSONArray payload){
        if(destroyed||ticket!=delivery)return;
        if(offset>=payload.length()){
            final int token=generation;
            web.evaluateJavascript("window.endBatch();true",v->{
                if(ticket==delivery&&!"true".equals(v))js("window.batchFailure()");
                if(ticket==delivery){
                    finishRefresh(token);
                    if(repairToken==token)repairAfterDelivery(token);
                }
            });
            return;
        }
        final boolean plain=MediaNetwork.plainMedia(sources.optJSONObject(selected));
        batches.execute(()->{
        if(ticket!=delivery)return;
        JSONArray batch=new JSONArray();
        int end=Math.min(offset+(refreshToken==generation?128:384),payload.length());
        for(int i=offset;i<end;i++){
            JSONObject row=payload.optJSONObject(i);
            String logo=row.optString("logo");
            if(plain&&logo.startsWith("http://")){
                try{
                    JSONObject copy=new JSONObject(row, new String[]{"id","name","kind","group","meta"});
                    batch.put(copy.put("logo",registerImage(logo)));
                }catch(JSONException e){batch.put(row);}
            }else batch.put(row);
        }
        String script="window.appendBatch(JSON.parse("+JSONObject.quote(batch.toString())+"));true";
        runOnUiThread(()->{
            if(!destroyed&&ticket==delivery)web.evaluateJavascript(script,v->{
                if(ticket!=delivery)return;
                if("true".equals(v))deliver(ticket,end,payload);
                else {finishRefresh(generation);js("window.batchFailure()");}
            });
        });
        });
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
        String name="episodes-"+Base64.encodeToString(digest,Base64.URL_SAFE|Base64.NO_WRAP);
        File dest=file(name),legacy=new File(getCacheDir(),name);
        if(!dest.exists()&&legacy.exists())legacy.renameTo(dest);
        return dest;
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
        if(refreshToken==generation){deferredSeries=key;return;}
        JSONObject source=sources.optJSONObject(selected);
        if(source==null||!"provider".equals(source.optString("kind")))return;
        for(int i=0;i<items.length();i++){
            JSONObject parent=items.getJSONObject(i);
            if(!key.equals(parent.getString("id"))||!parent.getJSONObject("meta").has("seriesID"))continue;
            int token=generation;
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
                        Map<String,String> snapshot=new HashMap<>(urls);
                        for(int n=0;n<next.length();n++){
                            JSONObject row=next.optJSONObject(n);
                            if(row.optJSONObject("meta").has("parentID")){
                                String eid=row.optString("id");snapshot.put(eid,streams.get(eid));
                            }
                        }
                        io.execute(()->cacheEpisodes(source,next,snapshot));
                    });
                }catch(Exception e){runOnUiThread(()->{if(token==generation){reason=Xtream.reason(e);publish(false,true);}});}
            });
            return;
        }
    }
    private LibraryPane inlineLibrary;
    private void libraryFrame(String address,double top,double bottom){
        android.net.Uri uri=android.net.Uri.parse(address);
        boolean visible=AudioLibraryActivity.allowed(uri)&&!"/youtube".equals(uri.getPath())&&top>=0&&bottom<=1&&bottom>top;
        if(inlineLibrary!=null&&(!visible||!inlineLibrary.url.equals(uri))){
            inlineLibrary.close();
            inlineLibrary=null;
        }
        if(!visible)return;
        if(inlineLibrary==null){
            inlineLibrary=new LibraryPane(this,uri);
            root.addView(inlineLibrary.browser,root.indexOfChild(web)+1);
        }
        int height=web.getHeight();
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(web.getWidth(),(int)((bottom-top)*height));
        lp.topMargin=(int)Math.round(top*height);
        inlineLibrary.browser.setLayoutParams(lp);
    }
    private final ContentUpdates contentUpdates=new ContentUpdates();
    void command(JSONObject o)throws Exception{
        String value=o.optString("value");
        switch(o.getString("op")){
            case "radio":case "radioTimer":RadioService.command(this,o.getString("op"),value,o.optString("name"));break;
            case "inlineLibrary": libraryFrame(value,o.optDouble("top"),o.optDouble("bottom"));break;
            case "audioLibrary": startActivity(new Intent(this,AudioLibraryActivity.class).setData(android.net.Uri.parse(value)));break;
            case "mediaLink":if(value.startsWith("https://"))startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse(value)));break;
            case "content240":contentUpdates.request(this,value,o.getInt("ticket"));break;
            case "watchSave":
                if(value.length()<8192)getSharedPreferences("watchTogether",0).edit().putString("invite",value).apply();
                break;
            case "watchRestore":
                js("window.restoreWatch("+JSONObject.quote(getSharedPreferences("watchTogether",0).getString("invite",""))+")");
                break;
            case "ready":
                try(InputStream watch=getAssets().open("WatchTogether.js")){js(new String(limited(watch),"UTF-8"));}
                try(InputStream input=getAssets().open("android-library.js")){js(new String(limited(input),"UTF-8"));}
                js("window.boot("+JSONObject.quote(prefs.getString("state","{}"))+")");
                setClock(prefs.getLong("sleepUntil",0));open(prefs.getString("selected",""));break;
            case "seek":if(player!=null)seek((long)(1000*o.getDouble("seconds")));break;
            case "sync":if(player!=null&&(platform==null?player.getPlayWhenReady():wantPlay)!=value.equals("play"))togglePlay();break;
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
            case "update":if(refreshToken!=generation||!selected.equals(value))open(value,true);break;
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
        if(request==401||request==402){
            if(inlineLibrary!=null)inlineLibrary.result(request,result,data);
            return;
        }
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
    void open(String requested,boolean refresh){open(requested,refresh,false);}
    void open(String requested,boolean refresh,boolean replaceCorrupt){
        clearPreview();
        int token=++generation;
        repairToken=-1;
        refreshToken=refresh?token:-1;deferredSeries=null;
        String id=sources.has(requested)?requested:sources.length()>0?sources.keys().next():"";
        if(!selected.equals(id)){items=new JSONArray();streams.clear();byId.clear();posterAddresses.clear();}
        selected=id;
        posterTransport=mediaClient().newBuilder().callTimeout(8,TimeUnit.SECONDS).build();
        prefs.edit().putString("selected",id).apply();
        JSONObject source=sources.optJSONObject(id);
        boolean provider=source!=null&&"provider".equals(source.optString("kind"));
        final boolean retrySeries=refresh&&provider&&selected.equals(requested)&&
            (warning.startsWith("get_series")||reason.startsWith("get_series:"));
        final JSONArray oldRows=items;
        final Map<String,String> oldUrls=refresh&&provider&&!replaceCorrupt&&items.length()>0?new HashMap<>(streams):null;
        stage=refresh?(provider?"auth":"import"):"restore";reason="";warning="";accountData=new JSONObject();
        publish(source!=null,false);
        if(source==null){refreshToken=-1;return;}
        io.execute(()->{
            try{
                if(token!=generation)return;
                Map<String,String> urls=new HashMap<>();
                File saved=file("catalog-"+id);
                if(!refresh){
                    if(!saved.exists()&&!new File(saved.getPath()+".bak").exists()){
                        runOnUiThread(()->{if(token==generation)open(id,true);});
                        return;
                    }
                    try(InputStream input=new android.util.AtomicFile(saved).openRead()){
                        CatalogFile cached=CatalogFile.read(input,key(),source);
                        if(cached!=null){
                            if(provider)restoreEpisodes(source,cached.rows,cached.urls);
                            runOnUiThread(()->{if(token==generation){
                                if(provider&&!cached.warning.isEmpty())repairToken=token;
                                accountData=cached.account;warning=cached.warning;items=cached.rows;streams=cached.urls;publish(false,false);
                            }});
                            return;
                        }
                    }
                    JSONObject data=new JSONObject(new String(read(saved),"UTF-8"));
                    if(!CatalogFile.matches(data.getString("source"),source))throw new Xtream.Failure("manual");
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
                RefreshRows old=oldUrls==null?null:new RefreshRows(oldRows,oldUrls);
                boolean onlySeries=retrySeries&&old!=null&&old.live&&old.movies;
                // Empty provider categories can emit the same progress event thousands of times.
                String[] lastStage={""};
                JSONArray received=provider?client.catalogue(urls,action->{
                    if(token!=generation)throw new CancellationException();
                    if(lastStage[0].equals(action))return;
                    lastStage[0]=action;
                    runOnUiThread(()->{if(token==generation&&!stage.equals(action)){stage=action;publish(true,false);}});
                },old,onlySeries):load(source,id,urls);
                if(received.length()==0)throw new Xtream.Failure("empty");
                if(token!=generation)return;
                boolean partial=provider&&!client.warning.isEmpty();
                if(partial&&saved.exists()&&old==null)throw new Xtream.Failure(client.warning);
                final JSONArray list=partial&&old!=null?old.preserve(received,urls):received;
                if(partial&&old!=null&&list.length()==old.index.size())
                    throw new Xtream.Failure(client.warning);
                android.util.AtomicFile target=new android.util.AtomicFile(saved);
                FileOutputStream output=target.startWrite();
                try{
                    CatalogFile.write(output,key(),source,provider?client.account:new JSONObject(),provider?client.warning:"",list,urls);
                    if(token!=generation)throw new CancellationException();
                    long expected=output.getChannel().position();
                    output.getFD().sync();
                    target.finishWrite(output);
                    if(saved.length()!=expected)throw new IOException();
                }catch(Exception e){target.failWrite(output);throw e;}
                if(provider)restoreEpisodes(source,list,urls);
                runOnUiThread(()->{
                    if(token!=generation)return;
                    if(client!=null){accountData=client.account;warning=client.warning;}
                    items=list;streams=urls;publish(false,false);
                });
            }catch(Exception e){runOnUiThread(()->{
                if(token!=generation)return;
                if(!refresh){open(id,true,true);return;}
                finishRefresh(token);
                reason=Xtream.reason(e);publish(false,true);
            });}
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
                if(hud!=null&&hud.isShown()&&!locked)hud.setVisibility(View.GONE);else reveal();
                return true;
            }
            @Override public boolean onDoubleTap(MotionEvent e){
                if(player!=null&&!locked){full=!full;layoutPlayer();reveal();}
                view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);return true;
            }
            @Override public boolean onScroll(MotionEvent a,MotionEvent b,float dx,float dy){
                if(a==null||player==null)return false;
                if(Math.abs(a.getX()-b.getX())>Math.abs(a.getY()-b.getY()))return false;
                float shift=(a.getY()-b.getY())/view.getHeight();
                if(a.getX()>=view.getWidth()/2 && Math.abs(shift)<.04)return false;
                if(a.getX()<view.getWidth()/2){
                    WindowManager.LayoutParams w=getWindow().getAttributes();
                    w.screenBrightness=Math.max(0f,Math.min(1,initialLight+shift));getWindow().setAttributes(w);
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
        view.setOnTouchListener((v,e)->locked||player==null||detector.onTouchEvent(e));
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
            .setMediaInfo(info).setCurrentTime(position()).setAutoplay(true).build());
        if(platform==null)player.pause();else if(wantPlay)togglePlay();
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
    private FrameLayout hud;
    private LinearLayout tools,header,transportBar;
    private PlayerPanel.Icon transportIcon,lockIcon;
    private TextView heading,subtitle;
    private SeekBar timeline;
    private boolean locked,dragging;
    private final Runnable hideHud=()->{if(hud!=null&&!dragging&&!locked&&running())hud.setVisibility(View.GONE);};
    private void reveal(){
        if(hud==null||isInPictureInPictureMode())return;
        handler.removeCallbacks(hideHud);
        hud.setVisibility(View.VISIBLE);
        handler.postDelayed(hideHud,3500);
    }
    private LinearLayout bar(int gravity,int margin){
        LinearLayout row=new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackgroundColor(0x70000000);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(-1,dp(42),gravity);
        lp.bottomMargin=dp(margin);hud.addView(row,lp);return row;
    }
    private PlayerPanel.Icon icon(LinearLayout row,String path,String label,Runnable action){
        PlayerPanel.Icon b=new PlayerPanel.Icon(this,path,label,accent,()->{if(player!=null){reveal();action.run();}});
        row.addView(b,dp(40),dp(40));return b;
    }
    private TextView text(String title,int size){
        TextView t=new TextView(this);t.setText(title);t.setTextColor(0xffffffff);t.setTextSize(size);
        t.setSingleLine();t.setEllipsize(android.text.TextUtils.TruncateAt.END);
        t.setTypeface(android.graphics.Typeface.create("sans-serif-medium",0));return t;
    }
    private void updateHeader(){
        JSONObject row=byId.get(current);
        if(heading==null||row==null)return;
        heading.setText(row.optString("name"));subtitle.setText(row.optString("group"));
    }
    private void tracks(int type){
        PlayerPanel menu=new PlayerPanel(this,accent);
        boolean audio=type==C.TRACK_TYPE_AUDIO;
        if(platform!=null){
            if(!prepared)return;
            android.media.MediaPlayer engine=platform;
            android.media.MediaPlayer.TrackInfo[] tracks=engine.getTrackInfo();
            int typeId=audio?2:4;
            int selectedIndex=engine.getSelectedTrack(typeId);
            if(!audio&&selectedIndex>=0)menu.add(playbackGerman?"Aus":"Off",()->{if(platform==engine)engine.deselectTrack(selectedIndex);});
            boolean found=false;
            for(int i=0;i<tracks.length;i++)if(tracks[i].getTrackType()==typeId){
                found=true;int index=i;
                menu.add((i==selectedIndex?"✓ ":"")+tracks[i].getLanguage(),()->{if(platform==engine)engine.selectTrack(index);});
            }
            if(found)menu.show();else Toast.makeText(this,playbackGerman?"Keine Spuren":"No tracks",Toast.LENGTH_SHORT).show();
            return;
        }
        menu.add(playbackGerman?"Automatisch":"Automatic",()->player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
            .clearOverridesOfType(type).setTrackTypeDisabled(type,false).build()));
        if(!audio)menu.add(playbackGerman?"Aus":"Off",()->player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(type,true).build()));
        for(Tracks.Group g:player.getCurrentTracks().getGroups()){
            if(g.getType()!=type)continue;
            for(int i=0;i<g.length;i++){
                if(!g.isTrackSupported(i))continue;
                int index=i;
                Format f=g.getTrackFormat(i);
                String label=f.label!=null?f.label:f.language!=null?f.language:(audio?"Audio ":"CC ")+(i+1);
                menu.add((g.isTrackSelected(i)?"✓ ":"")+label,()->player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                    .setTrackTypeDisabled(type,false).setOverrideForType(new TrackSelectionOverride(g.getMediaTrackGroup(),index)).build()));
            }
        }
        menu.show();
    }
    private void preferences(JSONObject opts){
        PlayerPanel m=new PlayerPanel(this,accent);
        boolean de=playbackGerman;
        m.add("Fit",()->resize(0));m.add("Stretch",()->resize(3));m.add("Zoom",()->resize(4));
        m.add(de?"Geschwindigkeit":"Speed",()->{
            PlayerPanel speed=new PlayerPanel(this,accent);
            for(float rate:new float[]{.5f,.75f,1,1.25f,1.5f,1.75f,2})speed.add(rate+"×",()->speed(rate));
            speed.show();
        });
        m.add("Audio",()->tracks(C.TRACK_TYPE_AUDIO));
        m.add(de?"Untertitel":"Subtitles",()->tracks(C.TRACK_TYPE_TEXT));
        if(libraryPanel!=null)m.add(de?"Senderliste":"Channels",this::toggleStations);
        for(String key:new String[]{"intro","recap"})if(opts.optLong(key)>0)m.add((de?"Überspringen · ":"Skip ")+key,()->seek(opts.optLong(key)*1000));
        if(opts.optBoolean("next"))m.add(de?"Nächste Folge":"Next episode",()->{
            advanceEpisode(false);
        });
        m.add("Mini",()->{
            mini=!mini;int width=mini?(int)(root.getWidth()*.72):-1;
            video.setLayoutParams(new FrameLayout.LayoutParams(width,mini?width*9/16:-1,Gravity.TOP|Gravity.RIGHT));layoutPlayer();
        });
        m.add(de?"Lautstärke +3 dB":"Volume +3 dB",()->{
            try{
                if(booster==null&&player.getAudioSessionId()>0){
                    booster=new android.media.audiofx.LoudnessEnhancer(player.getAudioSessionId());booster.setTargetGain(300);
                }
                if(booster!=null)booster.setEnabled(!booster.getEnabled());
            }catch(RuntimeException e){Toast.makeText(this,de?"Nicht unterstützt":"Not supported",Toast.LENGTH_SHORT).show();}
        });
        m.add("Google Cast",()->requestCast(de));m.show();
    }
    private LinearLayout episodeBox;
    private TextView episodeLabel;
    private ProgressBar episodeProgress;
    private boolean hasFollowing,automatic,cancelNext;
    private Boolean carryFull;
    private long carryDeadline;
    private void advanceEpisode(boolean ended){
        if(player==null||!hasFollowing)return;
        if(deadline>0&&deadline<=System.currentTimeMillis()){checkClock();return;}
        String id=current;
        carryFull=full;carryDeadline=deadline;
        stopVideo(ended);
        js("window.nextEpisode("+JSONObject.quote(id)+")");
    }
    private boolean episodePlayback,endPending;
    private long observedDuration,observedPosition,observedAt;
    private int observedGeneration=-1;
    private void observeEpisode(){
        if(observedGeneration!=mediaGeneration){
            observedGeneration=mediaGeneration;
            observedDuration=observedPosition=observedAt=0;
        }
        observedDuration=Math.max(observedDuration,duration());
        if(running()){
            observedPosition=position();
            observedAt=SystemClock.elapsedRealtime();
        }
    }
    static boolean atEpisodeEnd(long position,long duration,long longest,long last,long age){
        return duration>0&&longest>0&&duration>=longest-500&&position>=duration-500&&position<=duration+500
            &&age>=0&&age<=3000&&last>0&&last<=position+500&&position-last<=age*2+500;
    }
    private boolean confirmedEnd(){
        if(player==null||observedGeneration!=mediaGeneration||running())return false;
        if(platform==null){
            if(player.getPlaybackState()!=Player.STATE_ENDED||player.getPlayerError()!=null)return false;
        }else if(!prepared)return false;
        return atEpisodeEnd(position(),duration(),observedDuration,observedPosition,SystemClock.elapsedRealtime()-observedAt);
    }
    private void completedVideo(){
        if(deadline>0&&deadline<=System.currentTimeMillis()){checkClock();return;}
        if(!episodePlayback){stopVideo(true);return;}
        if(endPending||!confirmedEnd())return;
        endPending=true;
        if(hasFollowing&&automatic&&!cancelNext)showEpisode(0);
        ExoPlayer owner=player;
        android.media.MediaPlayer alternate=platform;
        int generation=mediaGeneration;
        handler.postDelayed(()->{
            if(player!=owner)return;
            endPending=false;
            if(platform!=alternate||generation!=mediaGeneration||!confirmedEnd())return;
            if(!hasFollowing||!automatic||cancelNext)stopVideo(true);else advanceEpisode(true);
        },250);
    }
    private void showEpisode(long left){
        if(episodeBox==null)return;
        boolean visible=left>=0&&left<=10000&&!locked&&!cancelNext&&!isInPictureInPictureMode();
        episodeBox.setVisibility(visible?View.VISIBLE:View.GONE);
        if(!visible)return;
        long seconds=(left+999)/1000;
        episodeLabel.setText(playbackGerman?"Nächste Folge in "+seconds+" Sekunden":"Next episode in "+seconds+" seconds");
        episodeProgress.setProgress(10-(int)seconds);
    }
    private void episodeControls(JSONObject opts){
        hasFollowing=opts.optBoolean("next")&&libraryPanel==null;
        JSONObject entry=byId.get(current);
        episodePlayback=hasFollowing||(entry!=null&&"series".equals(entry.optString("kind")));
        endPending=false;
        automatic=opts.optBoolean("autoPlay",true);
        cancelNext=false;
        if(!hasFollowing||!automatic)return;
        int tint=accent;
        try{tint=android.graphics.Color.parseColor(opts.optString("uiAccent"));}catch(IllegalArgumentException ignored){}
        episodeBox=new LinearLayout(this);
        episodeBox.setVisibility(View.GONE);
        episodeBox.setGravity(Gravity.CENTER_VERTICAL);
        episodeBox.setPadding(dp(12),dp(6),dp(6),dp(6));
        android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable();
        bg.setColor(0xe6000000);bg.setStroke(dp(1),tint);bg.setCornerRadius(dp(15));episodeBox.setBackground(bg);
        LinearLayout go=new LinearLayout(this);go.setOrientation(LinearLayout.VERTICAL);
        episodeLabel=text("",14);episodeLabel.setTextColor(tint);go.addView(episodeLabel);
        episodeProgress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
        episodeProgress.setMax(10);episodeProgress.setProgressTintList(android.content.res.ColorStateList.valueOf(tint));
        go.addView(episodeProgress,-1,dp(8));go.setGravity(Gravity.CENTER);go.setMinimumHeight(dp(44));
        go.setOnClickListener(v->advanceEpisode(false));episodeBox.addView(go);
        icon(episodeBox,CLOSE,playbackGerman?"Abbrechen":"Cancel",()->{cancelNext=true;episodeBox.setVisibility(View.GONE);});
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(-2,-2,Gravity.TOP|Gravity.CENTER_HORIZONTAL);
        lp.topMargin=dp(48);video.addView(episodeBox,lp);
    }
    private void buildHud(JSONObject opts){
        boolean de=playbackGerman;
        locked=false;dragging=false;
        hud=new FrameLayout(this);video.addView(hud);
        header=bar(Gravity.TOP,0);
        icon(header,CLOSE,de?"Schließen":"Close",()->stopVideo(false));
        LinearLayout titles=new LinearLayout(this);titles.setOrientation(LinearLayout.VERTICAL);
        heading=text(opts.optString("title"),15);subtitle=text("",12);subtitle.setTextColor(0xffcccccc);
        titles.addView(heading);titles.addView(subtitle);updateHeader();
        header.addView(titles,new LinearLayout.LayoutParams(0,-2,1));
        if(libraryPanel!=null)icon(header,LIST,de?"Senderliste":"Channels",this::toggleStations);
        icon(header,SHARE,de?"Titel teilen":"Share title",()->startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND)
            .setType("text/plain").putExtra(Intent.EXTRA_TEXT,heading.getText().toString()),null)));
        transportBar=bar(Gravity.BOTTOM,42);
        transportIcon=icon(transportBar,PLAY,de?"Wiedergabe / Pause":"Play / pause",()->togglePlay());
        timeline=new SeekBar(this);timeline.setMax(1000);
        timeline.setProgressTintList(android.content.res.ColorStateList.valueOf(accent));
        if(libraryPanel==null){
            android.graphics.drawable.GradientDrawable knob=new android.graphics.drawable.GradientDrawable();
            knob.setShape(android.graphics.drawable.GradientDrawable.OVAL);
            knob.setSize(dp(20),dp(20));
            knob.setColor(android.graphics.Color.WHITE);
            timeline.setThumb(knob);
        }else timeline.setThumbTintList(android.content.res.ColorStateList.valueOf(accent));
        timeline.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){dragging=true;}
            public void onProgressChanged(SeekBar s,int progress,boolean user){}
            public void onStopTrackingTouch(SeekBar s){
                dragging=false;
                if(player!=null&&duration()>0)seek(duration()*s.getProgress()/1000);
                reveal();
            }
        });
        transportBar.addView(timeline,new LinearLayout.LayoutParams(0,-1,1));
        icon(transportBar,VOLUME,de?"Lautstärke":"Volume",()->getSystemService(android.media.AudioManager.class)
            .adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC,0,android.media.AudioManager.FLAG_SHOW_UI));
        icon(transportBar,PIP,de?"Bild in Bild":"Picture in picture",this::pip);
        tools=bar(Gravity.BOTTOM,0);
        lockIcon=icon(tools,UNLOCK,de?"Sperre":"Lock",()->{
            locked=!locked;lockIcon.set(locked?LOCK:UNLOCK);
            header.setVisibility(locked?View.INVISIBLE:View.VISIBLE);
            transportBar.setVisibility(header.getVisibility());
            for(int i=1;i<tools.getChildCount();i++)tools.getChildAt(i).setVisibility(header.getVisibility());
            if(libraryPanel!=null)libraryPanel.setVisibility(locked?View.GONE:full?View.GONE:View.VISIBLE);
        });
        if(libraryPanel!=null){
            icon(tools,PREV,de?"Vorheriger Sender":"Previous channel",()->stepStation(-1));
            icon(tools,NEXT,de?"Nächster Sender":"Next channel",()->stepStation(1));
        }else for(int delta:new int[]{-10,10}){
            TextView t=text(delta<0?"−10s":"+10s",13);t.setGravity(Gravity.CENTER);t.setTextColor(accent);
            t.setOnClickListener(v->{reveal();seek(Math.max(0,position()+delta*1000));});tools.addView(t,dp(40),-1);
        }
        boolean nextEpisode=libraryPanel==null&&opts.optBoolean("next");
        if(nextEpisode){
            PlayerPanel.Icon next=icon(tools,"M22 2V22M2 2L19 12L2 22Z",de?"Nächste Folge":"Next episode",()->advanceEpisode(false));
            next.setLayoutParams(new LinearLayout.LayoutParams(dp(48),dp(42)));
        }
        if(libraryPanel==null)icon(transportBar,"M4 12h.2M12 12h.2M20 12h.2",de?"Ton und Untertitel":"Audio and subtitles",()->{
            PlayerPanel m=new PlayerPanel(this,accent);
            m.add("Audio",()->tracks(C.TRACK_TYPE_AUDIO));
            m.add(de?"Untertitel":"Subtitles",()->tracks(C.TRACK_TYPE_TEXT));
            m.show();
        }).paint.setStrokeWidth(4);
        episodeControls(opts);
        clockButton=text("",14);clockButton.setTextColor(accent);clockButton.setGravity(Gravity.CENTER);
        clockButton.setContentDescription(de?"Schlaftimer":"Sleep timer");
        tools.addView(clockButton,new LinearLayout.LayoutParams(0,-1,1));updateTimer();
        clockButton.setOnClickListener(v->{
            PlayerPanel menu=new PlayerPanel(this,accent);
            for(int n:new int[]{15,30,45,60,90,120})menu.add(n+" min",()->{setClock(System.currentTimeMillis()+n*60000L);updateTimer();});
            menu.add(de?"Timer ausschalten":"Cancel timer",()->{setClock(0);updateTimer();});menu.show();
        });
        icon(tools,FULL,de?"Vollbild":"Full screen",()->{full=!full;layoutPlayer();});
        icon(tools,SETTINGS,de?"Einstellungen":"Settings",()->preferences(opts));
        if(!nextEpisode)tools.addView(new View(this),dp(40),1);
        reveal();
    }
    private android.media.MediaPlayer platform;
    private RangeMedia alternateData;
    private boolean prepared,platformTried,wantPlay,livePlatform;
    private long resumeMs;

    private void closePlatform(){
        android.media.MediaPlayer old=platform;
        RangeMedia data=alternateData;
        platform=null;alternateData=null;prepared=false;
        // The channel may already have changed. Use the identity of this fallback.
        boolean closingLive=livePlatform;
        livePlatform=false;
        if(closingLive && data!=null){
            if(old!=null)old.setDisplay(null);
            // OkHttp can drain the HTTP body in close(). Never do this on the UI thread.
            new Thread(()->{
                try{data.close();}
                finally{if(old!=null)runOnUiThread(old::release);}
            },"Live-close").start();
            return;
        }
        if(data!=null)data.close();
        if(old!=null)old.release();
    }
    private boolean liveFrame, liveSelectionTried, liveFormatTried;
    private void checkLiveVideo(){
        if(liveFrame || platform!=null || stableSince==0 || !player.isPlaying() ||
           SystemClock.elapsedRealtime()-stableSince<6000 || !liveVideo() || !hasWindowFocus())return;
        if(platformTried){
            player.stop();loadingBox.setVisibility(View.GONE);
            Toast.makeText(this,playbackGerman?"Live TV: Kein abspielbares Videobild empfangen.":"Live TV: no playable video received.",Toast.LENGTH_LONG).show();
            return;
        }
        if(!liveSelectionTried){
            liveSelectionTried=true;
            Tracks tracks=player.getCurrentTracks();
            if(!tracks.isTypeSelected(C.TRACK_TYPE_VIDEO)){
                for(Tracks.Group group:tracks.getGroups()){
                    if(group.getType()!=C.TRACK_TYPE_VIDEO)continue;
                    for(int i=0;i<group.length;i++)if(group.isTrackSupported(i)){
                        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                            .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO,false)
                            .setOverrideForType(new TrackSelectionOverride(group.getMediaTrackGroup(),i)).build());
                        stableSince=SystemClock.elapsedRealtime();
                        return;
                    }
                }
            }
        }
        startPlatform();
    }
    private static final java.util.regex.Pattern RADIO_LABEL=java.util.regex.Pattern.compile("(?iu)\\bradio\\b");
    private boolean liveVideo(){
        if(stations.isEmpty())return false;
        JSONObject row=byId.get(current);
        if(row==null || !"live".equals(row.optString("kind")))return false;
        JSONObject meta=row.optJSONObject("meta");
        if(meta!=null && ("radio".equalsIgnoreCase(meta.optString("type")) ||
                          "radio".equalsIgnoreCase(meta.optString("tvg-type"))))return false;
        return !RADIO_LABEL.matcher(row.optString("group")+" "+row.optString("name")).find();
    }
    private void platformFailure(){
        long saved=position();
        closePlatform();
        if(player==null)return;
        surface.setPlayer(player);
        if(liveVideo()){
            // startPlatform stopped ExoPlayer. A seek alone cannot leave STATE_IDLE.
            bufferingAt=0;
            if(wantPlay)recover(null,playbackGerman);
            else {player.pause();player.prepare();}
            return;
        }
        if(saved>0)player.seekTo(saved);
        loadingBox.setVisibility(View.GONE);
        Toast.makeText(this,playbackGerman?"Format oder Stream nicht verfügbar":"Format or stream unavailable",Toast.LENGTH_LONG).show();
        if(stations.isEmpty())stopVideo(false);
    }
    private void prepareLive(){
        if(player==null || destroyed || surface==null)return;
        try{player.prepare();player.play();}
        catch(IllegalStateException invalid){
            bufferingAt=0;
            loadingBox.setVisibility(View.GONE);
            Toast.makeText(this,playbackGerman?"Live TV: Decoderstart fehlgeschlagen.":"Live TV decoder failed to start.",Toast.LENGTH_LONG).show();
        }
    }
    private void startPlatform(){
        final int ticket=++mediaGeneration;
        platformTried=true;
        livePlatform=liveVideo();
        resumeMs=position();wantPlay=player.getPlayWhenReady();
        player.stop();surface.setPlayer(null);
        bufferingAt=SystemClock.elapsedRealtime();
        loadingBox.setVisibility(View.VISIBLE);
        try{
            final RangeMedia source=new RangeMedia(mediaClient(),streams.get(current));
            alternateData=source;
            final android.media.MediaPlayer engine=new android.media.MediaPlayer();
            platform=engine;
            engine.setDisplay(((SurfaceView)surface.getVideoSurfaceView()).getHolder());
            engine.setOnErrorListener((mp,what,extra)->{if(mp==platform)platformFailure();return true;});
            engine.setOnCompletionListener(mp->{
                if(mp!=platform)return;
                if(stations.isEmpty())completedVideo();
                else{closePlatform();surface.setPlayer(player);recover(null,playbackGerman);}
            });
            engine.setOnVideoSizeChangedListener((mp,w,h)->{
                if(mp==platform&&h>0){
                    AspectRatioFrameLayout frame=surface.findViewById(androidx.media3.ui.R.id.exo_content_frame);
                    if(frame!=null)frame.setAspectRatio((float)w/h);
                }
            });
            engine.setOnPreparedListener(mp->{
                if(mp!=platform)return;
                try{
                    prepared=true;bufferingAt=0;
                    surface.findViewById(androidx.media3.ui.R.id.exo_shutter).setVisibility(View.INVISIBLE);
                    if(resumeMs>0&&!liveVideo())mp.seekTo(resumeMs,android.media.MediaPlayer.SEEK_CLOSEST_SYNC);
                    if(wantPlay){mp.start();measure(true);}
                    if(liveVideo())handler.postDelayed(()->{
                        if(ticket!=mediaGeneration || mp!=platform || !prepared || player==null)return;
                        boolean missing;
                        try{missing=mp.getVideoWidth()<=0 || mp.getVideoHeight()<=0;}
                        catch(IllegalStateException invalid){missing=true;}
                        if(missing)platformFailure();
                    },6000);
                    refreshVideoPolicy();
                    loadingBox.setVisibility(View.GONE);reveal();
                }catch(RuntimeException e){platformFailure();}
            });
            new Thread(()->{
                try{
                    source.getSize();
                    runOnUiThread(()->{
                        if(ticket!=mediaGeneration||platform!=engine)return;
                        try{engine.setDataSource(source);engine.prepareAsync();}
                        catch(RuntimeException e){platformFailure();}
                    });
                }catch(Exception e){runOnUiThread(()->{if(engine==platform)platformFailure();});}
            },"MediaProbe").start();
        }catch(RuntimeException e){platformFailure();}
    }
    private boolean running(){
        try{return platform!=null?prepared&&platform.isPlaying():player!=null&&player.isPlaying();}
        catch(IllegalStateException e){return false;}
    }
    private long position(){
        try{return platform!=null?(prepared?platform.getCurrentPosition():resumeMs):player==null?0:player.getCurrentPosition();}
        catch(IllegalStateException e){return resumeMs;}
    }
    private long duration(){
        try{return platform!=null?(prepared?platform.getDuration():0):player==null?0:player.getDuration();}
        catch(IllegalStateException e){return 0;}
    }
    private void seek(long value){
        if(platform==null){if(player!=null)player.seekTo(value);return;}
        resumeMs=value;
        try{if(prepared)platform.seekTo(value,android.media.MediaPlayer.SEEK_CLOSEST_SYNC);}catch(IllegalStateException ignored){}
    }
    private void resize(int mode){surface.setResizeMode(mode);}
    private void speed(float rate){
        if(platform==null)player.setPlaybackSpeed(rate);
        else if(prepared)try{
            platform.setPlaybackParams(platform.getPlaybackParams().setSpeed(rate));
            if(!wantPlay)platform.pause();
        }catch(RuntimeException e){Toast.makeText(this,playbackGerman?"Nicht unterstützt":"Not supported",Toast.LENGTH_SHORT).show();}
    }
    private void togglePlay(){
        if(platform==null){if(player.getPlayWhenReady())player.pause();else player.play();return;}
        wantPlay=!wantPlay;
        if(prepared)try{if(wantPlay)platform.start();else platform.pause();measure(wantPlay);refreshVideoPolicy();}
        catch(IllegalStateException e){platformFailure();}
    }
    private TextView clockButton;
    private boolean full;
    private final ArrayList<JSONObject> displayed=new ArrayList<>();
    private void updateTimer(){
        if(clockButton==null)return;
        long remaining=Math.max(0,(deadline-System.currentTimeMillis()+999)/1000);
        clockButton.setText(remaining==0?"☾":String.format(Locale.ROOT,"☾ %d:%02d",remaining/60,remaining%60));
    }
    private void layoutPlayer(){
        if(player==null||surface==null||clockButton==null||hud==null)return;
        boolean pip=isInPictureInPictureMode();
        boolean split=!pip&&!full&&!mini&&libraryPanel!=null;
        int height=split?Math.min(Math.max(dp(180),video.getWidth()*9/16),Math.max(dp(145),video.getHeight()*48/100)):-1;
        if(!pip&&!mini&&!full&&libraryPanel==null)height=Math.min(video.getWidth()*9/16,video.getHeight());
        if(hud!=null){
            hud.setLayoutParams(new FrameLayout.LayoutParams(-1,height,libraryPanel==null?Gravity.CENTER:Gravity.TOP));
            if(pip)hud.setVisibility(View.GONE);
        }
        if(episodeBox!=null&&pip)episodeBox.setVisibility(View.GONE);
        if(stationNotice!=null&&pip)stationNotice.setVisibility(View.GONE);
        if(height==0)return;
        surface.setLayoutParams(new FrameLayout.LayoutParams(-1,height,libraryPanel==null?Gravity.CENTER:Gravity.TOP));
        if(libraryPanel!=null){
            FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(split?-1:Math.min(dp(350),video.getWidth()*3/4),-1,Gravity.RIGHT);
            params.topMargin=split?height:dp(52);
            libraryPanel.setLayoutParams(params);
            libraryPanel.setVisibility(split?View.VISIBLE:View.GONE);
        }
        if(locked&&libraryPanel!=null)libraryPanel.setVisibility(View.GONE);
    }
    @Override public void onPictureInPictureModeChanged(boolean pip,android.content.res.Configuration config){
        super.onPictureInPictureModeChanged(pip,config);
        shareVideoAudio(pip);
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
    static String stationKey(String name){
        return java.text.Normalizer.normalize(name,java.text.Normalizer.Form.NFKD)
            .toLowerCase(Locale.ROOT).replace("ß","ss").replaceAll("[^\\p{L}\\p{N}]","");
    }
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
        if(player==null||index<0||index>=stations.size()||locked)return;
        if(full)libraryPanel.setVisibility(View.GONE);
        String id=stations.get(index).optString("id");
        if(id.equals(current)||!streams.containsKey(id))return;
        report(false);
        mediaGeneration++;
        stableSince=0;attempts=0;alternateTried=false;bufferingAt=0;
        player.stop();
        player.clearMediaItems();
        if(liveSelectionTried)player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
            .clearOverridesOfType(C.TRACK_TYPE_VIDEO).build());
        liveFrame=false;liveSelectionTried=false;liveFormatTried=false;
        closePlatform();platformTried=false;surface.setPlayer(player);current=id;updateHeader();reveal();
        stationIndex=index;
        stationPanel.invalidateViews();
        player.setMediaItem(MediaItem.fromUri(streams.get(id)));
        if(liveVideo())prepareLive();
        else {player.prepare();player.play();}
        announceStation();
        video.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
    }
    private void announceStation(){
        if(stations.isEmpty()||stationNotice==null||stationIndex<0||stationIndex>=stations.size())return;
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
    private final ExecutorService guideWorker=Executors.newSingleThreadExecutor();
    private final android.util.LruCache<String,JSONArray> guideData=new android.util.LruCache<>(120);
    private final android.util.LruCache<String,Long> guideTimes=new android.util.LruCache<>(120);
    private final Set<String> guidePending=new HashSet<>();
    private void guideResult(String key,JSONArray data){
        guidePending.remove(key);
        guideData.put(key,data);guideTimes.put(key,SystemClock.elapsedRealtime());
        refreshVisibleGuide(key);
    }
    private long lastGuideTick;
    private void refreshVisibleGuide(String changed){
        if(stationPanel==null)return;
        long now=System.currentTimeMillis(),elapsed=SystemClock.elapsedRealtime();
        for(int i=0;i<stationPanel.getChildCount();i++){
            LinearLayout row=(LinearLayout)stationPanel.getChildAt(i);
            LinearLayout stack=(LinearLayout)row.getChildAt(1);
            LinearLayout panel=(LinearLayout)stack.getChildAt(1);
            JSONObject entry=(JSONObject)row.getTag();
            if(entry==null)continue;
            String key=selected+":"+entry.optString("id");
            if(changed!=null){
                if(changed.equals(key))bindGuide(panel,entry);
                continue;
            }
            JSONArray list=guideData.get(key);
            Long when=guideTimes.get(key);
            if(list==null||when==null||elapsed-when>(list.length()>0?600000:90000))
                loadGuide(entry.optString("id"),key);
            if(panel.getTag() instanceof Long && now>=(Long)panel.getTag()){
                bindGuide(panel,entry);
                continue;
            }
            for(int j=0;j<panel.getChildCount();j++){
                View child=panel.getChildAt(j);
                if(!(child instanceof ProgressBar))continue;
                JSONObject p=(JSONObject)child.getTag();
                long start=p.optLong("start");
                ((ProgressBar)child).setProgress((int)(100*(now-start)/(p.optLong("end")-start)));
            }
        }
    }
    private void loadGuide(String id,String key){
        if(guidePending.size()>=12||!guidePending.add(key))return;
        JSONObject source=sources.optJSONObject(selected);
        web.evaluateJavascript("window.liveGuide("+JSONObject.quote(id)+")",raw->{
            JSONArray local;
            try{local=new JSONArray(raw);}catch(Exception e){local=new JSONArray();}
            if(local.length()>0||source==null||!"provider".equals(source.optString("kind"))||!id.matches("xc-live-[0-9]+")||destroyed){
                guideResult(key,local);return;
            }
            guideWorker.execute(()->{
                JSONArray rows=new JSONArray();
                try{rows=new Xtream(source).guide(id.substring(8));}catch(Exception ignored){}
                final JSONArray result=rows;
                runOnUiThread(()->guideResult(key,result));
            });
        });
    }
    private String range(JSONObject p){
        java.text.SimpleDateFormat fmt=new java.text.SimpleDateFormat("HH:mm",Locale.ROOT);
        return fmt.format(new Date(p.optLong("start")))+" – "+fmt.format(new Date(p.optLong("end")));
    }
    private void bindGuide(LinearLayout panel,JSONObject entry){
        String id=entry.optString("id"),key=selected+":"+id;
        JSONArray list=guideData.get(key);
        Long when=guideTimes.get(key);
        if(list==null||when==null||SystemClock.elapsedRealtime()-when>(list.length()>0?600000:90000))loadGuide(id,key);
        panel.removeAllViews();panel.setVisibility(View.GONE);panel.setTag(null);
        if(list==null||list.length()==0)return;
        long now=System.currentTimeMillis();
        for(int i=0;i<list.length();i++){
            JSONObject p=list.optJSONObject(i);
            if(p==null||p.optLong("end")<=now)continue;
            boolean later=p.optLong("start")>now;
            long boundary=p.optLong(later?"start":"end");
            if(panel.getTag()==null||boundary<(Long)panel.getTag())panel.setTag(boundary);
            TextView label=text((later?(playbackGerman?"Danach: ":"Next: "):range(p)+" · ")+p.optString("title"),12);
            panel.addView(label);panel.setVisibility(View.VISIBLE);
            if(later)break;
            ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);
            bar.setProgressTintList(android.content.res.ColorStateList.valueOf(accent));
            bar.setProgress((int)(100*(now-p.optLong("start"))/(p.optLong("end")-p.optLong("start"))));
            bar.setTag(p);panel.addView(bar,-1,dp(9));
        }
        panel.setOnClickListener(v->{
            ArrayList<String> lines=new ArrayList<>();
            for(int i=0;i<list.length();i++){
                JSONObject p=list.optJSONObject(i);
                if(p!=null)lines.add(android.text.format.DateFormat.format("dd.MM. ",p.optLong("start"))+range(p)+" · "+p.optString("title"));
            }
            new AlertDialog.Builder(this).setTitle(entry.optString("name")).setItems(lines.toArray(new String[0]),null)
                .setPositiveButton(playbackGerman?"Schließen":"Close",null).show();
        });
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
        View groups=icon(filters,LIST,de?"Kategorien":"Categories",()->{});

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
                    LinearLayout stack=new LinearLayout(MainActivity.this);stack.setOrientation(LinearLayout.VERTICAL);
                    stack.addView(new TextView(MainActivity.this));
                    LinearLayout guide=new LinearLayout(MainActivity.this);guide.setOrientation(LinearLayout.VERTICAL);
                    guide.setPadding(dp(12),0,dp(8),dp(8));guide.setFocusable(false);
                    stack.addView(guide);row.addView(stack,new LinearLayout.LayoutParams(0,-2,1));
                    row.setDescendantFocusability(ViewGroup.FOCUS_BLOCK_DESCENDANTS);
                }
                JSONObject entry=displayed.get(i);
                boolean active=current.equals(entry.optString("id"));
                loadStationIcon((ImageView)row.getChildAt(0),entry.optString("logo"));
                LinearLayout stack=(LinearLayout)row.getChildAt(1);
                TextView text=(TextView)stack.getChildAt(0);
                row.setTag(entry);
                bindGuide((LinearLayout)stack.getChildAt(1),entry);
                text.setText((active?"▶  ":"")+entry.optString("name"));
                text.setTextColor(active?accent:0xffffffff);
                row.setBackgroundColor(active?(accent&0xffffff)|0x33000000:0);
                text.setPadding(dp(12),dp(14),dp(8),dp(14));
                return row;
            }
        });
        Runnable filter=()->{
            String term=stationKey(search.getText().toString());
            displayed.clear();
            if(term.isEmpty())displayed.addAll(stations);
            else for(int i=0;i<items.length();i++){
                JSONObject row=items.optJSONObject(i);
                if(row!=null&&"live".equals(row.optString("kind"))&&stationKey(row.optString("name")).contains(term))
                    displayed.add(row);
            }
            ((BaseAdapter)stationPanel.getAdapter()).notifyDataSetChanged();
        };
        search.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){filter.run();}
        });
        groups.setOnClickListener(v->{
            PlayerPanel popup=new PlayerPanel(this,accent);
            Set<String> names=new TreeSet<>();
            for(JSONObject row:byId.values())if("live".equals(row.optString("kind")))names.add(row.optString("group"));
            ArrayList<String> options=new ArrayList<>(names);options.add(0,null);
            for(String name:options)popup.add(name==null?(de?"Alle":"All"):name,()->{
                if(!stationKey(search.getText().toString()).isEmpty()){filter.run();return;}
                displayed.clear();
                for(int i=0;i<items.length();i++){
                    JSONObject row=items.optJSONObject(i);
                    if("live".equals(row.optString("kind"))&&(name==null||name.equals(row.optString("group"))))displayed.add(row);
                }
                ((BaseAdapter)stationPanel.getAdapter()).notifyDataSetChanged();
            });
            popup.show();
        });
        Set<String> saved=new HashSet<>();
        if(stars!=null)for(int j=0;j<stars.length();j++)saved.add(stars.optString(j));
        stationPanel.setOnItemLongClickListener((parent,cell,i,key)->{
            JSONObject row=displayed.get(i);
            String id=row.optString("id");
            boolean add=!saved.contains(id);
            String action=add?(de?"Zu Favoriten hinzufügen":"Add to favourites"):(de?"Aus Favoriten entfernen":"Remove from favourites");
            new AlertDialog.Builder(this).setTitle(row.optString("name")).setItems(new String[]{action},(dialog,index)->{
                if(add)saved.add(id);else saved.remove(id);
                js("window.liveFavourite("+JSONObject.quote(id)+","+add+")");
            }).setNegativeButton(de?"Abbrechen":"Cancel",null).show();
            return true;
        });
        stationPanel.setOnItemClickListener((parent,cell,i,key)->{
            JSONObject hit=displayed.get(i);
            String id=hit.optString("id");
            if(!stations.contains(hit)&&!locked&&player!=null&&streams.containsKey(id)&&byId.containsKey(id))
                prepareStations(id);
            filter.run();
            tune(stations.indexOf(hit));
            stationPanel.invalidateViews();
        });
        video.addView(libraryPanel);
        announceStation();
    }
    boolean alternateTried;
    long bufferingAt;
    private void recover(PlaybackException error,boolean de){
        if(player==null)return;
        // Extensionless live endpoints may return an HLS playlist to the progressive extractor.
        if(error!=null && error.errorCode==PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED &&
           !liveFormatTried && !platformTried && liveVideo()){
            MediaItem source=player.getCurrentMediaItem();
            if(source!=null && source.localConfiguration!=null &&
               androidx.media3.common.util.Util.inferContentType(source.localConfiguration.uri)==C.CONTENT_TYPE_OTHER){
                liveFormatTried=true;
                player.setMediaItem(source.buildUpon().setMimeType(MimeTypes.APPLICATION_M3U8).build());
                prepareLive();return;
            }
        }
        if(error!=null&&!platformTried&&((error.errorCode>=3001&&error.errorCode<=3004)||
            (error.errorCode>=4001&&error.errorCode<=4005)||error.errorCode==5001||error.errorCode==5002)){
            startPlatform();return;
        }
        String network=error==null?"network":Xtream.reason(error);
        int status=0;
        for(Throwable e=error;e!=null;e=e.getCause()){
            if(e instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)
                status=((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)e).responseCode;
            if(e instanceof androidx.media3.datasource.HttpDataSource.CleartextNotPermittedException)network="cleartext";
        }
        final boolean expiredLiveWindow=!stations.isEmpty() && error!=null && error.errorCode==PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW;
        boolean permanent=status==401||status==403||status==404||"cleartext".equals(network)||"tls".equals(network);
        final boolean live=liveVideo();
        if(live && status==410)permanent=true;
        JSONObject provider=sources.optJSONObject(selected);
        if(!(live && permanent)&&!expiredLiveWindow&&!alternateTried&&provider!=null&&"provider".equals(provider.optString("kind"))&&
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
        if(!permanent&&attempts<(live?2:RETRY_MS.length)){
            long delay=RETRY_MS[attempts++];
            int token=mediaGeneration;
            loadingBox.setVisibility(View.VISIBLE);
            loadingText.setText(de?"Verbindung wird wiederhergestellt …":"Reconnecting …");
            handler.postDelayed(()->{
                if(player==null||token!=mediaGeneration||player.isPlaying()||player.getPlaybackState()==Player.STATE_READY)return;
                if(deadline>0&&deadline<=System.currentTimeMillis()){checkClock();return;}
                // Retrying a stale segment at the same timestamp cannot rejoin a sliding live window.
                if(player.getPlaybackState()==Player.STATE_ENDED || expiredLiveWindow ||
                   (error==null && liveVideo() && player.isCurrentMediaItemLive() && player.isCurrentMediaItemDynamic()))
                    player.seekToDefaultPosition();
                if(live){
                    // Continuous TS has no byte-addressable DVR window. Discard the failed
                    // extractor and its old byte position before opening a fresh response.
                    MediaItem item=player.getCurrentMediaItem();
                    if(item!=null && !player.isCurrentMediaItemDynamic() && !player.isCurrentMediaItemSeekable()
                       && player.getDuration()==C.TIME_UNSET)player.setMediaItem(item);
                    liveFrame=false;
                    prepareLive();
                }
                else {player.prepare();player.play();}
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
        if(live && (status==404 || status==410))reason=(de?"Live TV derzeit nicht verfügbar":"Live TV currently unavailable")+" (HTTP "+status+")";
        else if(status==404)reason=de?"Stream aktuell nicht verfügbar (HTTP 404).":"Stream currently unavailable (HTTP 404).";
        else if("dns".equals(network))reason=de?"Stream-Host konnte nicht aufgelöst werden (DNS).":"Stream host DNS lookup failed.";
        else if("cleartext".equals(network))reason=de?"Android blockiert HTTP am Streamziel. HTTPS verwenden.":"Android blocked HTTP at the stream destination. Use HTTPS.";
        else if("tls".equals(network))reason=de?"Zertifikat oder TLS-Verbindung ungültig.":"TLS or certificate error.";
        else if(status!=0)reason+=" (HTTP "+status+")";
        else if(error!=null)reason+=" · "+error.getErrorCodeName();
        Toast.makeText(this,reason,Toast.LENGTH_LONG).show();
        if(stations.isEmpty())stopVideo(false);
        else loadingBox.setVisibility(View.GONE);
    }
    void play(String id,long seconds,boolean de,JSONObject opts){
        if(carryFull!=null&&carryDeadline>0&&carryDeadline<=System.currentTimeMillis()){
            carryFull=null;checkClock();return;
        }
        playbackGerman=de;platformTried=false;
        clearPreview();
        stopVideo(false);
        current=id;
        mediaGeneration++;
        stableSince=0;attempts=0;alternateTried=false;bufferingAt=0;
        prepareStations(id);
        JSONArray stars=opts.optJSONArray("favourites");
        mini=false;
        // Playback starts in the visible Activity. AudioService promotes itself in onStartCommand.
        // Avoid a foreground-start deadline racing decoder setup or a rapid stop.
        try{startService(new Intent(this,AudioService.class));}catch(IllegalStateException|SecurityException ignored){}
        video=new FrameLayout(this);
        root.addView(video);
        video.setBackgroundColor(0xff000000);
        PlayerView view=new PlayerView(this);
        video.addView(view);
        try{player=createPlayer(false);}
        catch(RuntimeException e){
            root.removeView(video);stopService(new Intent(this,AudioService.class));
            Toast.makeText(this,de?"Player konnte nicht starten":"Player could not start",Toast.LENGTH_LONG).show();
            js("window.playbackClosed()");return;
        }
        sharingVideoAudio=isInPictureInPictureMode();
        player.setAudioAttributes(androidx.media3.common.AudioAttributes.DEFAULT,!sharingVideoAudio);
        view.setUseController(false);view.setPlayer(player);
        gestures(view);
        surface=view;full=carryFull==null?stations.isEmpty():carryFull;carryFull=null;
        installControls(de,stars);
        buildHud(opts);
        video.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{if(r-l!=or-ol||b-t!=ob-ot)layoutPlayer();});
        video.post(this::layoutPlayer);
        final ExoPlayer owner=player;
        liveFrame=false;liveSelectionTried=false;liveFormatTried=false;
        player.addListener(new Player.Listener(){
            @Override public void onRenderedFirstFrame(){if(player==owner)liveFrame=true;}
            @Override public void onEvents(Player source,Player.Events events){
                if(player==owner && platform==null && events.containsAny(
                        Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_PLAY_WHEN_READY_CHANGED,
                        Player.EVENT_PLAYBACK_STATE_CHANGED))refreshVideoPolicy();
            }
            @Override public void onIsPlayingChanged(boolean running){if(player==owner&&platform==null){stableSince=running?SystemClock.elapsedRealtime():0;measure(running);}}
            public void onPlaybackStateChanged(int state){
                if(player!=owner||platform!=null)return;
                bufferingAt=state==Player.STATE_BUFFERING?SystemClock.elapsedRealtime():0;
                loadingBox.setVisibility(state==Player.STATE_BUFFERING?View.VISIBLE:View.GONE);
                if(state==Player.STATE_READY){
                    loadingText.setText(de?"Stream wird geladen …":"Loading stream …");
                }
                if(state==Player.STATE_ENDED){
                    if(deadline>0&&deadline<=System.currentTimeMillis()){checkClock();return;}
                    if(stations.isEmpty())completedVideo();
                    else recover(null,de);
                }
            }
            public void onPlayerError(PlaybackException error){
                if(player!=owner || platform!=null)return;
                if(!liveVideo()){recover(error,de);return;}
                // Leave the decoder callback before stopping or replacing its media source.
                int ticket=mediaGeneration;
                handler.post(()->{
                    if(!destroyed && player==owner && ticket==mediaGeneration && platform==null &&
                       owner.getPlayerError()!=null)recover(error,de);
                });
            }
        });
        player.setMediaItem(MediaItem.fromUri(streams.get(id)));
        if(seconds>0)player.seekTo(seconds*1000);
        if(liveVideo())prepareLive();
        else {player.prepare();player.play();}
        handler.postDelayed(tick,1000);
    }
    int ticks;
    final Runnable tick=new Runnable(){public void run(){
        if(player==null)return;
        updateTimer();
        if(episodePlayback&&!endPending)observeEpisode();
        if(episodeBox!=null)showEpisode(duration()>0?duration()-position():-1);
        if(stationPanel!=null&&stationPanel.isShown()&&SystemClock.elapsedRealtime()-lastGuideTick>=15000){
            lastGuideTick=SystemClock.elapsedRealtime();
            refreshVisibleGuide(null);
        }
        if(hud!=null&&hud.isShown()){
            transportIcon.set(running()?PAUSE:PLAY);
            long d=duration();timeline.setEnabled(d>0&&(prepared||player.isCurrentMediaItemSeekable()));
            if(!dragging&&d>0)timeline.setProgress((int)(position()*1000/d));
        }
        if(!stations.isEmpty()&&!liveFrame)checkLiveVideo();
        if(bufferingAt>0&&SystemClock.elapsedRealtime()-bufferingAt>(liveVideo()?16000:30000)){
            if(platform!=null){platformFailure();return;}
            bufferingAt=0;player.stop();
            recover(null,playbackGerman);
        }
        if(prepared||player.getPlaybackState()==Player.STATE_READY)
            js("window.sample("+position()/1000.0+","+running()+")");
        if(stableSince>0&&SystemClock.elapsedRealtime()-stableSince>=60000)attempts=0;
        if(running()&&++ticks%5==0)report(false);
        handler.postDelayed(this,1000);
    }};
    void report(boolean ended){
        measure(!ended&&running());
        js("window.progress("+JSONObject.quote(current)+","+position()/1000+","+Math.max(0,duration()/1000)+","+ended+")");
    }
    void stopVideo(boolean end){
        episodeBox=null;episodeLabel=null;episodeProgress=null;
        videoPolicy(false);
        handler.removeCallbacks(tick);handler.removeCallbacks(hideHud);measure(false);hud=null;
        mediaGeneration++;stations.clear();displayed.clear();stationPanel=null;stationNotice=null;libraryPanel=null;surface=null;clockButton=null;
        castRequested=false;
        if(booster!=null){try{booster.release();}catch(RuntimeException ignored){}booster=null;}
        if(player!=null){stopService(new Intent(this,AudioService.class));report(end);measure(false);closePlatform();ExoPlayer previous=player;player=null;previous.release();root.removeView(video);js("window.playbackClosed()");}
    }
    void pip(){
        if(!destroyed&&!isFinishing()&&player!=null&&getPackageManager().hasSystemFeature("android.software.picture_in_picture"))
            try{enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(new android.util.Rational(16,9)).build());}catch(IllegalStateException|IllegalArgumentException|SecurityException ignored){}
    }
    private boolean automaticPip;
    private void refreshVideoPolicy(){
        boolean active=player!=null && !destroyed && !isFinishing() &&
            (platform!=null ? prepared && wantPlay :
             player.isPlaying() || (player.getPlayWhenReady() && player.getPlaybackState()==Player.STATE_BUFFERING));
        videoPolicy(active);
    }
    private void videoPolicy(boolean active){
        // Scope the wake flag to the attached video view, never to the catalogue.
        if(video!=null && video.getKeepScreenOn()!=active)video.setKeepScreenOn(active);
        if(Build.VERSION.SDK_INT<31 || destroyed || isFinishing())return;
        boolean enable=active && pipAllowed();
        if(automaticPip==enable)return;
        try{
            setPictureInPictureParams(new PictureInPictureParams.Builder()
                .setAspectRatio(new android.util.Rational(16,9)).setAutoEnterEnabled(enable).build());
            automaticPip=enable;
        }catch(IllegalStateException|IllegalArgumentException|SecurityException ignored){
            automaticPip=false;
        }
    }
    private boolean pipAllowed(){
        if(!getPackageManager().hasSystemFeature("android.software.picture_in_picture"))return false;
        AppOpsManager ops=getSystemService(AppOpsManager.class);
        try{
            return ops!=null && ops.checkOpNoThrow(AppOpsManager.OPSTR_PICTURE_IN_PICTURE,
                getApplicationInfo().uid,getPackageName())==AppOpsManager.MODE_ALLOWED;
        }catch(SecurityException denied){return false;}
    }
    @Override protected void onUserLeaveHint(){
        super.onUserLeaveHint();
        if(automaticPip || (running() && pipAllowed()))shareVideoAudio(true);
        if(!automaticPip && !isInPictureInPictureMode() && running() && pipAllowed())pip();
    }
    @Override public void onBackPressed(){if(player!=null&&full){full=false;layoutPlayer();return;}if(player!=null)stopVideo(false);else js("window.backPage()");}
    @Override protected void onDestroy(){destroyed=true;handler.removeCallbacksAndMessages(null);if(castManager!=null)castManager.removeSessionManagerListener(castListener,com.google.android.gms.cast.framework.CastSession.class);clearPreview();stopVideo(false);generation++;contentUpdates.close();guideWorker.shutdownNow();io.shutdownNow();batches.shutdownNow();artwork.shutdownNow();transport.dispatcher().cancelAll();transport.connectionPool().evictAll();if(web.getParent()!=null){root.removeView(web);web.destroy();}super.onDestroy();}
}
