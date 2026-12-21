package com.mancstream.iptv;

import okhttp3.*;
import java.net.*;
import javax.net.ssl.SSLException;
import org.json.JSONObject;

/** Separate from the authenticated API client. Only the player and playlist artwork
 * use this client. CDN and HLS hosts are assigned dynamically by the provider. */
final class MediaNetwork {
    static boolean plainMedia(JSONObject source){
        if(source==null)return false;
        String kind=source.optString("kind");
        return source.optBoolean("allowHTTP")||kind.equals("file")||kind.equals("link");
    }
    static OkHttpClient client(OkHttpClient pool,boolean plain){
        return pool.newBuilder()
            .followRedirects(true).followSslRedirects(true)
            .addNetworkInterceptor(chain->{
                Request req=chain.request();
                HttpUrl url=req.url();
                if(!url.username().isEmpty()||!url.password().isEmpty())
                    throw new ProtocolException("Invalid media URL");
                if(!url.isHttps()){
                    if(!plain)throw new UnknownServiceException("HTTP not enabled for playlist");
                    if(chain.call().request().isHttps())throw new SSLException("HTTPS downgrade");
                    if(req.header("Authorization")!=null||req.header("Cookie")!=null)
                        throw new ProtocolException("HTTP credentials");
                }
                Response response=chain.proceed(req);
                if(response.isRedirect()&&url.isHttps()){
                    String location=response.header("Location");
                    HttpUrl target=location==null?null:url.resolve(location);
                    if(target!=null&&!target.isHttps()){
                        response.close();
                        throw new SSLException("HTTPS downgrade");
                    }
                }
                return response;
            }).build();
    }
}
