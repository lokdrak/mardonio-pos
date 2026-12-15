package com.mardoniocafe.pos;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "LanPrinter")
public class LanPrinterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private Socket createWifiPreferredSocket() {
        try {
            Context ctx = getContext();
            if (ctx != null) {
                ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    for (Network network : cm.getAllNetworks()) {
                        NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                        if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
                            return network.getSocketFactory().createSocket();
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return new Socket();
    }

    private void closeQuietly(Socket socket) {
        if (socket != null) {
            try {
                socket.close();
            } catch (Exception ignored) {}
        }
    }

    @PluginMethod
    public void sendRaw(PluginCall call) {
        final String host = call.getString("host", "").trim();
        final int port = call.getInt("port", 9100);
        final String dataBase64 = call.getString("dataBase64", "");
        final int timeoutMs = call.getInt("timeoutMs", 3000);
        final int requestedRetries = call.getInt("retries", 3);
        final int maxAttempts = Math.max(1, Math.min(5, requestedRetries));

        if (host.isEmpty()) {
            call.reject("IP de impresora requerida");
            return;
        }
        if (dataBase64.isEmpty()) {
            call.reject("Datos ESC/POS vacíos");
            return;
        }

        final byte[] bytes;
        try {
            bytes = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (Exception e) {
            call.reject("Datos ESC/POS inválidos", e);
            return;
        }

        executor.execute(() -> {
            Exception lastError = null;
            for (int attempt = 1; attempt <= maxAttempts; attempt++) {
                Socket socket = null;
                try {
                    socket = (attempt == maxAttempts && maxAttempts > 1)
                        ? new Socket()
                        : createWifiPreferredSocket();
                    socket.connect(new InetSocketAddress(host, port), timeoutMs);
                    socket.setSoTimeout(timeoutMs);
                    socket.setTcpNoDelay(true);

                    OutputStream out = socket.getOutputStream();
                    out.write(bytes);
                    out.flush();
                    Thread.sleep(120);

                    JSObject res = new JSObject();
                    res.put("ok", true);
                    res.put("bytesSent", bytes.length);
                    res.put("attempts", attempt);
                    call.resolve(res);
                    return;
                } catch (Exception e) {
                    lastError = e;
                    if (attempt < maxAttempts) {
                        try {
                            Thread.sleep(attempt * 350L);
                        } catch (InterruptedException ie) {
                            Thread.currentThread().interrupt();
                            break;
                        }
                    }
                } finally {
                    closeQuietly(socket);
                }
            }
            String msg = lastError != null && lastError.getMessage() != null ? lastError.getMessage() : "sin respuesta";
            call.reject("Error TCP LAN tras " + maxAttempts + " intentos: " + msg, lastError);
        });
    }

    @PluginMethod
    public void testConnection(PluginCall call) {
        final String host = call.getString("host", "").trim();
        final int port = call.getInt("port", 9100);
        final int timeoutMs = call.getInt("timeoutMs", 3000);

        if (host.isEmpty()) {
            call.reject("IP de impresora requerida");
            return;
        }

        executor.execute(() -> {
            long start = System.currentTimeMillis();
            Socket socket = null;
            try {
                socket = createWifiPreferredSocket();
                socket.connect(new InetSocketAddress(host, port), timeoutMs);
                long latency = System.currentTimeMillis() - start;

                JSObject res = new JSObject();
                res.put("reachable", true);
                res.put("latencyMs", latency);
                call.resolve(res);
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("reachable", false);
                res.put("error", e.getMessage());
                call.resolve(res);
            } finally {
                closeQuietly(socket);
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
    }
}
