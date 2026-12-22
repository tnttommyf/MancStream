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
    private LibraryPane pane;
    static boolean allowed(Uri url) {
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
        pane=new LibraryPane(this,url);
        browser=pane.browser;
        root.addView(browser,new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,0,1));
        setContentView(root);

    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        String callback=intent.getStringExtra("youtubeReturn");
        if(callback!=null && "/youtube".equals(getIntent().getData().getPath())){
            browser.evaluateJavascript("window.youtubeReturn("+org.json.JSONObject.quote(callback)+")",null);
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(pane!=null)pane.result(request,result,data);
    }
    @Override protected void onDestroy(){
        if(pane!=null)pane.close();
        super.onDestroy();
    }
}
