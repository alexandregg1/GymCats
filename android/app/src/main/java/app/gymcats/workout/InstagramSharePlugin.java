package app.gymcats.workout;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "InstagramShare")
public class InstagramSharePlugin extends Plugin {

    private static final String INSTAGRAM_PACKAGE = "com.instagram.android";
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();

    private boolean isInstagramInstalled(Context ctx) {
        try {
            ctx.getPackageManager().getPackageInfo(INSTAGRAM_PACKAGE, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private String sanitizeName(String raw) {
        String name = (raw == null || raw.trim().isEmpty())
            ? ("gymcats-" + System.currentTimeMillis() + ".png")
            : raw.trim();
        name = name.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (!name.toLowerCase().endsWith(".png")) {
            name = name + ".png";
        }
        return name;
    }

    @PluginMethod
    public void shareToInstagramStory(PluginCall call) {
        final String base64 = call.getString("base64");
        if (base64 == null || base64.isEmpty()) {
            call.reject("Imagem vazia");
            return;
        }
        final String fileName = sanitizeName(call.getString("fileName"));
        final boolean isSticker = call.getBoolean("isSticker", false);
        final String topColor = call.getString("topColor", "#1A0B33");
        final String bottomColor = call.getString("bottomColor", "#0D061A");

        final Context ctx = getContext();
        if (!isInstagramInstalled(ctx)) {
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("reason", "not_installed");
            call.resolve(ret);
            return;
        }

        ioExecutor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                File outFile = new File(ctx.getCacheDir(), fileName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                String authority = ctx.getPackageName() + ".fileprovider";
                Uri contentUri = FileProvider.getUriForFile(ctx, authority, outFile);

                Intent intent = new Intent("com.instagram.share.ADD_TO_STORY");
                intent.setPackage(INSTAGRAM_PACKAGE);
                intent.setFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

                if (isSticker) {
                    intent.setType("image/png");
                    intent.putExtra("interactive_asset_uri", contentUri);
                    intent.putExtra("top_background_color", topColor);
                    intent.putExtra("bottom_background_color", bottomColor);
                } else {
                    intent.setDataAndType(contentUri, "image/png");
                }

                ctx.grantUriPermission(
                    INSTAGRAM_PACKAGE,
                    contentUri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                );

                if (getActivity() != null) {
                    getActivity().runOnUiThread(() -> {
                        try {
                            getActivity().startActivity(intent);
                            JSObject ret = new JSObject();
                            ret.put("opened", true);
                            call.resolve(ret);
                        } catch (Exception e) {
                            JSObject ret = new JSObject();
                            ret.put("opened", false);
                            ret.put("reason", e.getMessage());
                            call.resolve(ret);
                        }
                    });
                } else {
                    ctx.startActivity(intent);
                    JSObject ret = new JSObject();
                    ret.put("opened", true);
                    call.resolve(ret);
                }
            } catch (Exception e) {
                call.reject("Erro ao preparar imagem para o Instagram: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void saveToGallery(PluginCall call) {
        final String base64 = call.getString("base64");
        if (base64 == null || base64.isEmpty()) {
            call.reject("Imagem vazia");
            return;
        }
        final String fileName = sanitizeName(call.getString("fileName"));
        final Context ctx = getContext();

        ioExecutor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String savedUri = null;

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = ctx.getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Images.Media.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/GymCats");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        call.reject("Não foi possível criar arquivo na galeria");
                        return;
                    }
                    try (OutputStream os = resolver.openOutputStream(uri)) {
                        if (os == null) {
                            call.reject("Não foi possível gravar na galeria");
                            return;
                        }
                        os.write(bytes);
                        os.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Images.Media.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    savedUri = uri.toString();
                } else {
                    File dir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                        "GymCats"
                    );
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, fileName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(ctx, new String[]{ outFile.getAbsolutePath() }, new String[]{ "image/png" }, null);
                    savedUri = Uri.fromFile(outFile).toString();
                }

                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("uri", savedUri);
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Erro ao salvar na galeria: " + e.getMessage());
            }
        });
    }
}
