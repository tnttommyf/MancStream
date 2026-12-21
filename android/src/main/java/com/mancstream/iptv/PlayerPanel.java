package com.mancstream.iptv;

import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import androidx.core.graphics.PathParser;
import java.util.*;

final class PlayerPanel {
    private final MainActivity host;
    private final int tint;
    private final LinearLayout rows;
    private final PopupWindow window;
    private int dp(int n){return Math.round(n*host.getResources().getDisplayMetrics().density);}
    PlayerPanel(MainActivity host,int tint){
        this.host=host;this.tint=tint;
        rows=new LinearLayout(host);
        rows.setOrientation(LinearLayout.VERTICAL);
        ScrollView scroll=new ScrollView(host);
        scroll.addView(rows);
        int width=Math.min(dp(265),host.root.getWidth()-dp(20));
        window=new PopupWindow(scroll,width,-2,true);
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(0xf515171f);bg.setStroke(dp(1),0x55444444|(tint&0x00ffffff));
        bg.setCornerRadius(dp(20));window.setBackgroundDrawable(bg);
        window.setElevation(dp(12));window.setOutsideTouchable(true);
        scroll.setClipToOutline(true);
    }
    void add(String label,Runnable action){
        TextView t=new TextView(host);
        t.setTypeface(Typeface.create("sans-serif-medium",Typeface.NORMAL));
        t.setText(label);t.setTextColor(label.startsWith("✓")?tint:Color.WHITE);
        t.setTextSize(15);t.setGravity(Gravity.CENTER_VERTICAL);t.setPadding(dp(18),dp(10),dp(16),dp(10));
        t.setMinHeight(dp(44));t.setOnClickListener(v->{window.dismiss();if(host.player!=null)action.run();});
        rows.addView(t,-1,-2);
    }
    void show(){
        window.setHeight(Math.min(host.root.getHeight()*3/4,dp(46)*rows.getChildCount()));
        window.showAtLocation(host.root,Gravity.CENTER,0,0);
    }
    static class Icon extends View {
        private Path path;
        final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        Icon(Context c,String d,String label,int tint,Runnable action){
            super(c);set(d);setContentDescription(label);
            paint.setColor(tint);paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(1.9f);
            paint.setStrokeCap(Paint.Cap.ROUND);paint.setStrokeJoin(Paint.Join.ROUND);
            setOnClickListener(v->action.run());
        }
        void set(String d){path=PathParser.createPathFromPathData(d);invalidate();}
        @Override protected void onDraw(Canvas c){
            float scale=Math.min(getWidth(),getHeight())/42f;
            c.translate(getWidth()/2f-12*scale,getHeight()/2f-12*scale);c.scale(scale,scale);
            c.drawPath(path,paint);
        }
    }
    static final String CLOSE="M5 5L19 19M5 19L19 5",SHARE="M5 10V21H19V10M12 15V2M7 7L12 2L17 7",
        PIP="M2 5H22V19H2ZM12 11H20V17H12Z", PLAY="M6 3L20 12L6 21Z", PAUSE="M8 4V20M16 4V20",
        VOLUME="M2 9H6L11 5V19L6 15H2ZM15 8Q19 12 15 16M18 5Q25 12 18 19",
        FULL="M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15",
        LOCK="M5 10H19V21H5ZM8 10V6A4 4 0 0 1 16 6V10", UNLOCK="M5 10H19V21H5ZM8 10V6A4 4 0 0 1 16 6",
        SETTINGS="M12 2L14 5L18 4L20 7L19 10L22 12L20 16L17 16L16 20L12 22L9 19L5 20L3 16L5 13L2 10L4 6L8 6L9 3ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12",
        LIST="M4 6H20M4 12H20M4 18H20", STAR="M12 2L15 9H22L17 14L18 21L12 17L6 21L7 14L2 9H9Z",
        PREV="M4 5V19M19 5L7 12L19 19Z",NEXT="M20 5V19M5 5L17 12L5 19Z";
}
