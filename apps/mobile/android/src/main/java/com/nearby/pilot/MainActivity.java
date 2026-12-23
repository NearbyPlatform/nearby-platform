package com.nearby.pilot;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.*;
import android.text.InputType;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A native, synthetic-only read-only pilot. No real account or payment secrets. */
public final class MainActivity extends Activity {
    private static final String BASE = "http://127.0.0.1:8765";
    private static final String[] ROLES = {"customer","merchant","rider","owner","outlet","carrier","transport_partner","administrator"};
    private static final String[] LABELS = {"Customer","Merchant","Rider","Vehicle owner","Outlet / hub","Carrier","Transport partner","Administrator"};
    private final int forest = Color.rgb(20,77,71), ink = Color.rgb(25,57,52), mint = Color.rgb(236,247,239), muted = Color.rgb(84,111,103);
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private LinearLayout content;
    private String token;
    private String activeRole;
    private boolean busy;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(forest);
        getWindow().setNavigationBarColor(ink);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        showLogin("");
    }
    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private GradientDrawable bg(int color,int radius) {
        GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;
    }
    private TextView text(String label,int size,int color,boolean bold) {
        TextView view=new TextView(this);view.setText(label);view.setTextSize(size);view.setTextColor(color);
        if(bold)view.setTypeface(Typeface.DEFAULT,Typeface.BOLD);
        view.setLineSpacing(dp(2),1.06f);return view;
    }
    private LinearLayout column(int color,int padding,int radius) {
        LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
        layout.setPadding(dp(padding),dp(padding),dp(padding),dp(padding));layout.setBackground(bg(color,radius));return layout;
    }
    private void add(LinearLayout parent,View view,int gap){
        LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,-2);p.topMargin=dp(gap);parent.addView(view,p);
    }
    private Button button(String label,boolean primary) {
        Button b=new Button(this);b.setText(label);b.setTextSize(15);b.setAllCaps(false);
        b.setTextColor(primary?Color.WHITE:forest);b.setBackground(bg(primary?forest:Color.rgb(223,239,227),14));
        b.setMinHeight(dp(52));return b;
    }
    private void shell() {
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(mint);
        content=column(mint,20,0);
        // Honor system bars on edge-to-edge Android 15+ devices.
        content.setOnApplyWindowInsetsListener((v,insets)->{
            v.setPadding(dp(20),dp(20)+insets.getSystemWindowInsetTop(),dp(20),dp(20)+insets.getSystemWindowInsetBottom());
            return insets;
        });
        scroll.addView(content,new ScrollView.LayoutParams(-1,-2));setContentView(scroll);
        LinearLayout banner=column(forest,20,22);
        add(banner,text("Nearby",30,Color.WHITE,true),0);
        add(banner,text("Native development pilot",14,Color.rgb(203,234,214),false),2);
        add(content,banner,0);
    }
    private void showLogin(String message) {
        token=null;activeRole=null;busy=false;shell();
        add(content,text("Your department",26,ink,true),22);
        add(content,text("Connect to the local synthetic development server. Do not enter a real account password.",15,muted,false),6);
        LinearLayout form=column(Color.WHITE,16,18);add(content,form,20);
        add(form,text("Department",14,ink,true),0);
        Spinner spinner=new Spinner(this);ArrayAdapter<String> adapter=new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,LABELS);
        spinner.setAdapter(adapter);spinner.setMinimumHeight(dp(52));add(form,spinner,4);
        add(form,text("Local development code",14,ink,true),16);
        EditText code=new EditText(this);code.setSingleLine(true);code.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        code.setHint("Ephemeral test code");code.setTextColor(ink);code.setHintTextColor(muted);add(form,code,4);
        Button signIn=button("Sign in",true);add(form,signIn,16);
        TextView status=text(message,14,muted,false);add(form,status,10);
        signIn.setOnClickListener(v->{
            if(busy)return;
            final String role=ROLES[spinner.getSelectedItemPosition()],access=code.getText().toString().trim();
            if(!access.matches("[A-Za-z0-9_-]{24,128}")){status.setText("Enter the generated synthetic code for this department.");return;}
            code.setText("");busy=true;signIn.setEnabled(false);status.setText("Connecting to local pilot…");
            executor.execute(()->{
                try {
                    JSONObject login=request("/login","POST",new JSONObject().put("role",role).put("code",access),null);
                    String issued=login.getString("token");
                    if(!issued.matches("[A-Za-z0-9_-]{43}")||!role.equals(login.getString("role"))||!"synthetic_native_development".equals(login.getString("mode")))throw new Exception("Unexpected development response.");
                    JSONObject workspace=request("/workspace","GET",null,issued);
                    if(!role.equals(workspace.getString("role")))throw new Exception("Unexpected department response.");
                    runOnUiThread(()->{if(!isDestroyed()){token=issued;activeRole=role;busy=false;showWorkspace(workspace);}});
                }catch(Exception e){runOnUiThread(()->{if(!isDestroyed()){busy=false;signIn.setEnabled(true);status.setText("Connection failed. Verify the local server and departmental test code.");}});}
            });
        });
    }
    private void showWorkspace(JSONObject workspace) {
        shell();
        add(content,text(workspace.optString("heading","Department workspace"),24,ink,true),20);
        add(content,text(workspace.optString("mission",""),14,muted,false),6);
        LinearLayout metrics=new LinearLayout(this);metrics.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout left=column(Color.WHITE,16,18),right=column(Color.WHITE,16,18);
        add(left,text(String.valueOf(workspace.optInt("active")),30,forest,true),0);add(left,text("Active shipments",13,muted,false),3);
        add(right,text(String.valueOf(workspace.optInt("completed")),30,forest,true),0);add(right,text("Completed steps",13,muted,false),3);
        LinearLayout.LayoutParams a=new LinearLayout.LayoutParams(0,-2,1);a.rightMargin=dp(8);metrics.addView(left,a);
        metrics.addView(right,new LinearLayout.LayoutParams(0,-2,1));add(content,metrics,18);
        JSONArray lanes=workspace.optJSONArray("lanes");LinearLayout queue=column(Color.WHITE,16,18);add(queue,text("Department queue",18,ink,true),0);
        if(lanes!=null)for(int i=0;i<lanes.length();i++){JSONObject lane=lanes.optJSONObject(i);if(lane==null)continue;
            add(queue,text(lane.optString("label")+"  ·  "+lane.optInt("count"),15,muted,false),10);}
        add(content,queue,14);add(content,text("Assigned shipments",20,ink,true),22);
        JSONArray items=workspace.optJSONArray("items");
        if(items!=null)for(int i=0;i<items.length();i++){
            JSONObject item=items.optJSONObject(i);if(item==null)continue;
            LinearLayout card=column(Color.WHITE,16,18);
            add(card,text(item.optString("tracking"),16,forest,true),0);
            add(card,text(item.optString("origin")+" → "+item.optString("destination"),15,ink,false),8);
            String stage=item.optString("status").replace('_',' ');
            add(card,text(stage+"  ·  "+item.optString("weightKg")+" kg",13,muted,false),6);
            int total=Math.max(1,item.optInt("totalSteps")),done=Math.max(0,Math.min(total,item.optInt("completedSteps")));
            ProgressBar bar=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);bar.setMax(total);bar.setProgress(done);bar.setProgressTintList(android.content.res.ColorStateList.valueOf(forest));add(card,bar,10);
            add(card,text(item.optBoolean("done")?"Department step complete":item.optBoolean("ready")?item.optString("action","Ready for review"):"Awaiting preceding participant",13,forest,true),6);
            add(content,card,10);
        }
        add(content,text("Read-only synthetic records. No parcel handover, GPS, payment or live-account changes are available in this development build.",13,muted,false),18);
        Button refresh=button("Refresh workspace",true),logout=button("Sign out",false);add(content,refresh,16);add(content,logout,10);
        refresh.setOnClickListener(v->{
            if(busy||token==null)return;busy=true;refresh.setEnabled(false);logout.setEnabled(false);
            final String issued=token,role=activeRole;
            executor.execute(()->{try{
                JSONObject updated=request("/workspace","GET",null,issued);
                if(!role.equals(updated.getString("role")))throw new Exception("Department mismatch");
                runOnUiThread(()->{if(!isDestroyed()){busy=false;showWorkspace(updated);}});
            }catch(Exception e){runOnUiThread(()->{if(!isDestroyed())showLogin("Session or local connection ended. Sign in again.");});}});
        });
        logout.setOnClickListener(v->{
            if(busy)return;final String issued=token;showLogin("Signed out on this device.");
            executor.execute(()->{try{if(issued!=null)request("/logout","POST",new JSONObject(),issued);}catch(Exception ignored){/* local session cleared; server expires */}});
        });
    }
    private static JSONObject request(String path,String method,JSONObject payload,String token) throws Exception {
        if(!("/login".equals(path)||"/workspace".equals(path)||"/logout".equals(path)))throw new Exception("Invalid fixture route");
        HttpURLConnection connection=(HttpURLConnection)new URL(BASE+path).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(5000);connection.setReadTimeout(5000);
            connection.setUseCaches(false);connection.setRequestMethod(method);
            connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("X-Nearby-Development","native-fixture-v1");
            if(token!=null)connection.setRequestProperty("Authorization","Bearer "+token);
            if(payload!=null){byte[] data=payload.toString().getBytes(StandardCharsets.UTF_8);connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type","application/json");connection.setFixedLengthStreamingMode(data.length);
                try(OutputStream out=connection.getOutputStream()){out.write(data);}
            }
            int status=connection.getResponseCode();if(status<200||status>=300)throw new Exception("Local fixture request failed");
            try(InputStream in=connection.getInputStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
                byte[] buffer=new byte[4096];int n;
                while((n=in.read(buffer))!=-1){if(bytes.size()+n>131072)throw new Exception("Local response too large");bytes.write(buffer,0,n);}
                return new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
            }
        }finally{connection.disconnect();}
    }
    @Override protected void onDestroy(){token=null;activeRole=null;executor.shutdownNow();super.onDestroy();}
}
