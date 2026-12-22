package com.mancstream.iptv;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.database.Cursor;

/** Separate origin, no native IPTV bridge. Only grant access to user-selected documents. */
public final class AudioLibraryActivity extends Activity {
    private WebView browser;
    private ValueCallback<Uri[]> pending;
    private static boolean allowed(Uri url) {
        return url!=null && "https".equals(url.getScheme()) &&
            "mancstream.tnttommy-f.workers.dev".equals(url.getEncodedAuthority()) &&
            ("/youtube".equals(url.getEncodedPath()) || "/audio".equals(url.getEncodedPath()) || "/books".equals(url.getEncodedPath()));
    }
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri url=getIntent().getData();
        if(!allowed(url)){finish();return;}
        LinearLayout root=new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff000000);
        root.setFitsSystemWindows(true);
        TextView close=new TextView(this);
        close.setText("⊗");
        close.setTextColor(0xffffffff);
        close.setTextSize(27);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("de".equals(url.getQueryParameter("lang"))?"Schließen":"Close");
        close.setOnClickListener(v->finish());
        int side=Math.round(48*getResources().getDisplayMetrics().density);
        root.addView(close,side,side);
        browser=new WebView(this);
        WebSettings settings=browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if("/audio".equals(url.getPath())){
            browser.setDownloadListener((address,agent,disposition,mime,length)->{
                Uri target=Uri.parse(address);
                if(!"https".equals(target.getScheme())||!url.getEncodedAuthority().equals(target.getEncodedAuthority())||
                    !target.getPath().startsWith("/api/file/")||!"download=1".equals(target.getQuery()))return;
                String file=URLUtil.guessFileName(address,disposition,mime).replaceAll("[^a-zA-Z0-9._ -]","_");
                android.app.DownloadManager.Request req=new android.app.DownloadManager.Request(target);
                req.addRequestHeader("Cookie",CookieManager.getInstance().getCookie(address));
                req.setDestinationInExternalFilesDir(this,android.os.Environment.DIRECTORY_DOWNLOADS,file);
                req.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                getSystemService(android.app.DownloadManager.class).enqueue(req);
            });
        }
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if("/youtube".equals(url.getPath()) && "https".equals(u.getScheme())){
                    if(!r.isForMainFrame())return false;
                    boolean auth="accounts.google.com".equals(u.getEncodedAuthority()) && "/o/oauth2/v2/auth".equals(u.getPath());
                    if(auth || (r.hasGesture() && "www.youtube.com".equals(u.getEncodedAuthority()))){
                        CookieManager.getInstance().flush();
                        try{startActivity(new Intent(Intent.ACTION_VIEW,u));}
                        catch(android.content.ActivityNotFoundException e){Toast.makeText(AudioLibraryActivity.this,"Browser unavailable",Toast.LENGTH_LONG).show();}
                        return true;
                    }
                }
                return !allowed(u);
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(pending!=null)pending.onReceiveValue(null);
                pending=cb;
                if("/audio".equals(url.getPath()) && java.util.Arrays.asList(params.getAcceptTypes()).contains("application/x-mancstream-folder")){
                    try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE),2);}
                    catch(RuntimeException e){pending=null;cb.onReceiveValue(null);}
                    return true;
                }
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{startActivityForResult(i,1);}
                catch(RuntimeException e){pending=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        root.addView(browser,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));
        setContentView(root);
        browser.loadUrl(url.toString());
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        String callback=intent.getStringExtra("youtubeReturn");
        if(callback!=null && "/youtube".equals(getIntent().getData().getPath())){
            browser.evaluateJavascript("window.youtubeReturn("+org.json.JSONObject.quote(callback)+")",null);
        }
    }
    private void collect(Uri tree,String id,String prefix,ArrayList<Uri> files,org.json.JSONArray paths,int depth) {
        if(depth>32||files.size()>5000)throw new IllegalArgumentException();
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,id);
        String[] columns={Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE};
        try(Cursor c=getContentResolver().query(children,columns,null,null,null)){
            if(c==null)throw new IllegalStateException();
            while(c.moveToNext()){
                String child=c.getString(0),name=c.getString(1);
                if(Document.MIME_TYPE_DIR.equals(c.getString(2)))collect(tree,child,prefix+name+"/",files,paths,depth+1);
                else if(name.matches("(?i).+[.](mp3|m4a|m4b|aac|flac|wav|ogg|opus)")){
                    files.add(DocumentsContract.buildDocumentUriUsingTree(tree,child));
                    paths.put(prefix+name);
                }
            }
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==2 && pending!=null){
            ValueCallback<Uri[]> cb=pending;
            pending=null;
            Uri tree=data==null?null:data.getData();
            if(result!=RESULT_OK || tree==null || !"content".equals(tree.getScheme())){cb.onReceiveValue(null);return;}
            new Thread(()->{
                ArrayList<Uri> entries=new ArrayList<>();
                org.json.JSONArray paths=new org.json.JSONArray();
                try{
                    String doc=DocumentsContract.getTreeDocumentId(tree);
                    String folder=doc.substring(Math.max(doc.lastIndexOf('/'),doc.lastIndexOf(':'))+1);
                    collect(tree,doc,folder+"/",entries,paths,0);
                }catch(RuntimeException e){entries.clear();}
                runOnUiThread(()->{
                    if(isDestroyed())return;
                    if(entries.isEmpty()){
                        cb.onReceiveValue(null);
                        Toast.makeText(this,"Keine lesbaren Audiodateien / No readable audio",Toast.LENGTH_LONG).show();
                    }else browser.evaluateJavascript("window.audioPaths="+paths,ignored->cb.onReceiveValue(entries.toArray(new Uri[0])));
                });
            }).start();
            return;
        }
        if(request!=1||pending==null)return;
        ArrayList<Uri> files=new ArrayList<>();
        if(result==RESULT_OK&&data!=null){
            if(data.getClipData()!=null){
                for(int n=0;n<data.getClipData().getItemCount();n++)files.add(data.getClipData().getItemAt(n).getUri());
            }else files.add(data.getData());
        }
        files.removeIf(u->u==null||!"content".equals(u.getScheme()));
        ValueCallback<Uri[]> cb=pending;
        pending=null;
        cb.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));
    }
    @Override protected void onDestroy(){
        if(pending!=null)pending.onReceiveValue(null);
        if(browser!=null)browser.destroy();
        super.onDestroy();
    }
}
