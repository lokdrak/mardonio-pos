package com.mardoniocafe.pos;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LanPrinterPlugin.class);
        registerPlugin(SystemBrowserPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
