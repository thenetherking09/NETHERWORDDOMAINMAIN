import test from "node:test";
import assert from "node:assert/strict";
import retiredWorld from "../api/_handlers/world.js";
import retiredGalleryCards from "../api/_handlers/gallery-cards.js";
import retiredGalleryDownload from "../api/_handlers/gallery-card-download.js";
import privateMessages from "../api/_handlers/private-messages.js";

function responseRecorder() {
  const state = { statusCode:0, body:null, headers:{} };
  return {
    state,
    get statusCode() { return state.statusCode; },
    set statusCode(value) { state.statusCode=value; },
    setHeader(name,value) { state.headers[name]=value; },
    status(code) { state.statusCode=code; return this; },
    json(body) { state.body=body; return this; },
    end(payload) { state.body=JSON.parse(String(payload || "null")); }
  };
}

test("former outdoor RPG API rejects new gameplay actions", async () => {
  const res = responseRecorder();
  await retiredWorld({ method:"POST", headers:{ host:"localhost" } }, res);
  assert.equal(res.state.statusCode, 410);
  assert.equal(res.state.body.retired, true);
});

test("Shrine reward-card listing and download routes are retired", async () => {
  const listRes = responseRecorder();
  await retiredGalleryCards({ method:"GET", headers:{ host:"localhost" } }, listRes);
  assert.equal(listRes.state.statusCode, 410);
  assert.equal(listRes.state.body.retired, true);

  const downloadRes = responseRecorder();
  await retiredGalleryDownload({ method:"GET", headers:{ host:"localhost" } }, downloadRes);
  assert.equal(downloadRes.state.statusCode, 410);
  assert.equal(downloadRes.state.body.retired, true);
});

test("private correspondence rejects unauthenticated requests", async () => {
  const res = responseRecorder();
  await privateMessages({ method:"GET", url:"/api/private-messages?mode=directory", headers:{ host:"localhost" } }, res);
  assert.equal(res.state.statusCode, 401);
});
