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

/** Separate origin, no native IPTV bridge. Only grant access to user-selected documents. */
public final class AudioLibraryActivity extends Activity {
    private WebView browser;
    private ValueCallback<Uri[]> pending;
    private static boolean allowed(Uri url) {
        return url!=null && "https".equals(url.getScheme()) &&
            "mancstream.tnttommy-f.workers.dev".equals(url.getEncodedAuthority()) &&
            ("/audio".equals(url.getEncodedPath()) || "/books".equals(url.getEncodedPath()));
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
        browser.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                return !allowed(r.getUrl());
            }
        });
        browser.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
                if(pending!=null)pending.onReceiveValue(null);
                pending=cb;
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
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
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
