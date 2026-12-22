package com.mancstream.iptv;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

public final class YoutubeReturn extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri u=getIntent().getData();
        if(u!=null && "mancstreamyt".equals(u.getScheme()) && "callback".equals(u.getEncodedAuthority()) && u.toString().length()<8192){
            startActivity(new Intent(this,AudioLibraryActivity.class)
                .setData(Uri.parse("https://mancstream.tnttommy-f.workers.dev/youtube?app=1"))
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("youtubeReturn",u.toString()));
        }
        finish();
    }
}
