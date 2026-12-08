package com.mardoniocafe.pos;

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

    @PluginMethod
    public void sendRaw(PluginCall call) {
        final String host = call.getString("host", "").trim();
        final int port = call.getInt("port", 9100);
        final String dataBase64 = call.getString("dataBase64", "");
        final int timeoutMs = call.getInt("timeoutMs", 4500);

        if (host.isEmpty()) {
            call.reject("IP de impresora requerida");
            return;
        }
        if (dataBase64.isEmpty()) {
            call.reject("Datos ESC/POS vacíos");
            return;
        }

        executor.execute(() -> {
            Socket socket = null;
            try {
                byte[] bytes = Base64.decode(dataBase64, Base64.DEFAULT);
                socket = new Socket();
                socket.connect(new InetSocketAddress(host, port), timeoutMs);
                socket.setSoTimeout(timeoutMs);

                OutputStream out = socket.getOutputStream();
                out.write(bytes);
                out.flush();

                JSObject res = new JSObject();
                res.put("ok", true);
                res.put("bytesSent", bytes.length);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Error TCP LAN: " + e.getMessage(), e);
            } finally {
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (Exception ignored) {}
                }
            }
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
                socket = new Socket();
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
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (Exception ignored) {}
                }
            }
        });
    }
}
