import React from 'react';

export default function PrinterConnectionPanel({
  connected,
  connection,
  printer,
  printerOptions,
  agentToken,
  onConnectionChange,
  onPrinterChange,
  onTokenChange,
  onConnect
}) {
  return (
    <section className="admin-panel">
      <div className="admin-panel-title">
        <div>
          <h2>Printer connection</h2>
          <p>USB and Wi-Fi/network printers installed in Windows appear here.</p>
        </div>
        <span className={connected ? 'admin-online' : 'admin-offline'}>{connected ? 'Connected · Windows' : 'Not connected'}</span>
      </div>
      <div className="admin-printer-grid">
        <label>Connection type
          <select value={connection} onChange={(event) => onConnectionChange(event.target.value)}>
            <option>USB</option>
            <option>Wi-Fi / Network</option>
          </select>
        </label>
        <label>Windows printer
          <select value={printer} onChange={(event) => onPrinterChange(event.target.value)}>
            <option value="">Choose printer</option>
            {printerOptions.map((item) => <option key={item.name} value={item.name}>{item.name} · {item.port}</option>)}
          </select>
        </label>
      </div>
      <div className="admin-agent-row">
        <label>Local agent pairing token
          <input type="password" value={agentToken} onChange={(event) => onTokenChange(event.target.value)} placeholder="Paste token from Windows agent setup" />
        </label>
        <button className="admin-primary" onClick={onConnect}>Connect & find printers</button>
      </div>
      <p className="admin-help">Copies, paper size and colour come from each order. Windows manages USB and network printers through its installed printer queue.</p>
    </section>
  );
}
