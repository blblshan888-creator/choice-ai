# Choice AI 高德地图接入

## 需要准备

在高德开放平台创建应用，并添加平台类型为“Web 服务”的 Key。当前项目不需要 JS API Key、`securityJsCode`、Android/iOS Key 或地图 SDK。

开发阶段先不要开启数字签名。正式上线后建议为生产 Key 配置服务器公网出口 IP 白名单；这里不是填写用户手机 IP。

## 本地配置

复制 `.env.example` 为 `.env.local`，填写：

```env
CHOICE_PLACE_PROVIDER=amap
AMAP_WEB_SERVICE_KEY=你的Web服务Key
ENABLE_CHOICE_ADMIN=false
```

环境变量修改后必须完整重启应用。不要把 Key 放进任何 `NEXT_PUBLIC_` 变量，也不要提交 `.env.local`。

## 数据流程

1. 浏览器通过 HTTPS 和用户授权获取 WGS84 坐标及精度范围。
2. `/api/location/resolve` 在服务端调用高德坐标转换接口，得到 GCJ-02 坐标。
3. 服务端调用逆地理编码，返回可读地址、区县和 `adcode`。
4. 之后的周边 POI、路线和静态地图统一使用高德坐标。
5. 精确坐标、地址和定位精度仅写入当前标签页的 `sessionStorage`；长期本地数据只保留“本次定位点”。

Mock 模式不会把坐标发送给高德，界面会明确提示尚未进行高德坐标校准。

## 验证

启动应用后访问 `/api/health`。真实模式应显示：

```json
{
  "provider": "amap",
  "configured": true,
  "capabilities": {
    "poiSearch": true,
    "routeEstimate": true,
    "staticMap": true,
    "coordinateConversion": true,
    "reverseGeocoding": true
  }
}
```

然后在 HTTPS 手机页面允许位置权限。条件确认页应显示解析后的真实地址和浏览器报告的精度范围；推荐结果应标记“来自高德地点服务”。

联网烟测会在未配置 `AMAP_WEB_SERVICE_KEY` 时自动跳过。具体配额以高德控制台“流量分析 → 配额管理”为准。

## 手机 HTTPS 测试

`http://192.168.x.x:3000`、`http://172.x.x.x:3000` 等局域网地址只能用于查看页面，手机浏览器不会把它们视为定位所需的安全上下文。不要删除应用中的 HTTPS 检查，也不要用自签名证书冒充正式测试环境。

临时联调可以使用 Cloudflare Quick Tunnel：

```bash
cloudflared tunnel --url http://localhost:3000
```

命令会生成随机的 `https://*.trycloudflare.com` 地址。它只适合测试：地址随进程结束失效、没有可用性保证，而且会把本地服务临时暴露到公网。正式发布应使用自己的 HTTPS 域名和受控部署环境。

在手机上打开 HTTPS 地址后，浏览器应进入系统位置授权流程。若提示“没有获得定位权限”，需要在浏览器和系统设置中允许位置访问；这与 HTTPS 问题不同。

## 常见错误

- `10001`：Key 无效或过期。
- `10002`：Key 没有对应服务权限。
- `10003`：当天配额用完。
- `10004`：请求过于频繁。
- `10005`：服务器出口 IP 不在白名单。
- `10007`：开启了数字签名，但请求没有正确签名。
- `10009`：错误使用了 JS API 等其他平台类型的 Key。
- `10010`：当前出口 IP 调用受限。

地点接口失败会明确降级到演示数据；坐标转换失败不会把未经校准的 GPS 坐标冒充为高德坐标，而是要求用户改用商圈或城市范围。
