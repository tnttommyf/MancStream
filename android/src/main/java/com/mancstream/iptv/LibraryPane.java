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

/** Dedicated cookie-bearing site with no access to the IPTV bridge. */
final class LibraryPane {
    final Activity host;
    final Uri url;
    final WebView browser;
    final boolean books,youtube;
    private boolean closed;
    private ValueCallback<Uri[]> pending;
    LibraryPane(Activity host, Uri url){
        this.host=host;
        this.url=url;
        books="/books".equals(url.getPath());
        youtube="/youtube".equals(url.getPath());
        browser=new WebView(host);
        if(!youtube)browser.setBackgroundColor(android.graphics.Color.TRANSPARENT);
        WebSettings settings=browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if(!youtube){
            // Fetch the current access handshake even on WebViews retaining an older portal.
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            browser.setDownloadListener((address,agent,disposition,mime,length)->{
                Uri target=Uri.parse(address);
                if(!"https".equals(target.getScheme())||!url.getEncodedAuthority().equals(target.getEncodedAuthority())||
                    !target.getPath().startsWith("/api/file/")||!"download=1".equals(target.getQuery()))return;
                String file=URLUtil.guessFileName(address,disposition,mime).replaceAll("[^a-zA-Z0-9._ -]","_");
                android.app.DownloadManager.Request req=new android.app.DownloadManager.Request(target);
                req.addRequestHeader("Cookie",CookieManager.getInstance().getCookie(address));
                req.setDestinationInExternalFilesDir(host,android.os.Environment.DIRECTORY_DOWNLOADS,file);
                req.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                host.getSystemService(android.app.DownloadManager.class).enqueue(req);
            });
        }
        browser.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView page,String address){
                String cover=url.getQueryParameter("cover");
                if(cover==null||!cover.matches("1[1-9]|[2-9][0-9]|[1-9][0-9]{2,3}")||closed)return;
                try(java.io.InputStream in=host.getAssets().open("metallic.css")){
                    java.io.ByteArrayOutputStream data=new java.io.ByteArrayOutputStream();
                    byte[] buf=new byte[4096];int n;
                    while((n=in.read(buf))!=-1)data.write(buf,0,n);
                    String css=data.toString("UTF-8");
                    if(Integer.parseInt(cover)>=16)css+="body[data-full]{--rim:var(--accent);--glass:var(--base);--shine:var(--accent);--glassTop:var(--glow)}";
                    if(youtube&&Integer.parseInt(cover)<=26)try(java.io.InputStream art=host.getAssets().open("full-"+cover+".jpg")){
                        data.reset();
                        while((n=art.read(buf))!=-1)data.write(buf,0,n);
                        css+="body[data-full]{--artwork:url(data:image/jpeg;base64,"+
                            android.util.Base64.encodeToString(data.toByteArray(),android.util.Base64.NO_WRAP)+")}";
                    }
                    page.evaluateJavascript("if(location.origin==='https://mancstream.tnttommy-f.workers.dev'&&!document.getElementById('metal239')){document.body.dataset.full='"+cover+"';const sheet=document.createElement('style');sheet.id='metal239';sheet.textContent="+org.json.JSONObject.quote(css)+";document.head.appendChild(sheet)}",null);
                }catch(java.io.IOException ignored){}
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                Uri u=r.getUrl();
                if("/youtube".equals(url.getPath()) && "https".equals(u.getScheme())){
                    if(!r.isForMainFrame())return false;
                    boolean auth="accounts.google.com".equals(u.getEncodedAuthority()) && "/o/oauth2/v2/auth".equals(u.getPath());
                    if(auth || (r.hasGesture() && "www.youtube.com".equals(u.getEncodedAuthority()))){
                        CookieManager.getInstance().flush();
                        try{host.startActivity(new Intent(Intent.ACTION_VIEW,u));}
                        catch(android.content.ActivityNotFoundException e){Toast.makeText(host,"Browser unavailable",Toast.LENGTH_LONG).show();}
                        return true;
                    }
                }
                return !AudioLibraryActivity.allowed(u);
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(pending!=null)pending.onReceiveValue(null);
                pending=cb;
                if(!youtube && java.util.Arrays.asList(params.getAcceptTypes()).contains("application/x-mancstream-folder")){
                    try{host.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE),402);}
                    catch(RuntimeException e){pending=null;cb.onReceiveValue(null);}
                    return true;
                }
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
                try{host.startActivityForResult(i,401);}
                catch(RuntimeException e){pending=null;cb.onReceiveValue(null);}
                return true;
            }
        });
        browser.loadUrl(url.toString());
    }
    private void collect(Uri tree,String id,String prefix,ArrayList<Uri> files,org.json.JSONArray paths,int depth) {
        if(depth>32||files.size()>5000)throw new IllegalArgumentException();
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,id);
        String[] columns={Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE};
        try(Cursor c=host.getContentResolver().query(children,columns,null,null,null)){
            if(c==null)throw new IllegalStateException();
            while(c.moveToNext()){
                String child=c.getString(0),name=c.getString(1);
                if(Document.MIME_TYPE_DIR.equals(c.getString(2)))collect(tree,child,prefix+name+"/",files,paths,depth+1);
                else if(name.matches(books?"(?i).+[.](pdf|epub|cbz|txt|fb2)":"(?i).+[.](mp3|m4a|m4b|aac|flac|wav|ogg|opus)")){
                    files.add(DocumentsContract.buildDocumentUriUsingTree(tree,child));
                    paths.put(prefix+name);
                }
            }
        }
    }
    void result(int request,int result,Intent data){

        if(request==402 && pending!=null){
            ValueCallback<Uri[]> cb=pending;
            pending=null;
            Uri tree=data==null?null:data.getData();
            if(result!=Activity.RESULT_OK || tree==null || !"content".equals(tree.getScheme())){cb.onReceiveValue(null);return;}
            new Thread(()->{
                ArrayList<Uri> entries=new ArrayList<>();
                org.json.JSONArray paths=new org.json.JSONArray();
                try{
                    String doc=DocumentsContract.getTreeDocumentId(tree);
                    String folder=doc.substring(Math.max(doc.lastIndexOf('/'),doc.lastIndexOf(':'))+1);
                    collect(tree,doc,folder+"/",entries,paths,0);
                }catch(RuntimeException e){entries.clear();}
                host.runOnUiThread(()->{
                    if(closed||host.isDestroyed())return;
                    if(entries.isEmpty()){
                        cb.onReceiveValue(null);
                        Toast.makeText(host,"Keine lesbaren Dateien / No readable files",Toast.LENGTH_LONG).show();
                    }else browser.evaluateJavascript("window.audioPaths="+paths,ignored->cb.onReceiveValue(entries.toArray(new Uri[0])));
                });
            }).start();
            return;
        }
        if(request!=401||pending==null)return;
        ArrayList<Uri> files=new ArrayList<>();
        if(result==Activity.RESULT_OK&&data!=null){
            if(data.getClipData()!=null){
                for(int n=0;n<data.getClipData().getItemCount();n++)files.add(data.getClipData().getItemAt(n).getUri());
            }else files.add(data.getData());
        }
        files.removeIf(u->u==null||!"content".equals(u.getScheme()));
        ValueCallback<Uri[]> cb=pending;
        pending=null;
        cb.onReceiveValue(files.isEmpty()?null:files.toArray(new Uri[0]));
    }
    void close(){
        closed=true;
        if(pending!=null)pending.onReceiveValue(null);
        pending=null;
        if(browser.getParent() instanceof ViewGroup)((ViewGroup)browser.getParent()).removeView(browser);
        if(!youtube)CookieManager.getInstance().flush();
        browser.destroy();
    }
}
