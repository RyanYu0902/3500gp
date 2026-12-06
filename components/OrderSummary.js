export function OrderSummary({ counts }) {
  const total = counts.reduce((sum, item) => sum + Number(item.count), 0);
  return (
    <div className="summary-grid">
      <div className="summary-card">
        <span>TOTAL ORDERS</span><strong>{total}</strong><small>All orders</small>
      </div>
      {counts.map(item => (
        <div className="summary-card" key={item.status}>
          <span>{item.status.toUpperCase()}</span><strong>{Number(item.count)}</strong><small>Orders</small>
        </div>
      ))}
    </div>
  );
}
