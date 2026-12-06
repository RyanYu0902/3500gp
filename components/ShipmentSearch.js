import { STATUS_FLOW } from '../lib/rules.js';

export function ShipmentSearch({ search, status }) {
  return (
    <form className="update-form" method="get">
      <label>
        Search <input name="search" defaultValue={search} placeholder="Tracking number, origin or destination"/>
      </label>
      <label>
        Status <select name="status" defaultValue={status}>
          <option value="">All statuses</option>
          {Object.keys(STATUS_FLOW).map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <button className="button button-dark">Search</button>
    </form>
  );
}
