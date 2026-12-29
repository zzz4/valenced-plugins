package zeno.linktofile;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicLong;

/** Downloads a Pixiv file in parallel parts, from the first mirror that answers. */
final class Download {
    private static final int PROBE = 1 << 20, THREADS = 6;

    private final String agent;
    private final File target;
    private final long limit;
    private final LinkToFile.Job job;
    private final AtomicLong received = new AtomicLong();
    private volatile long total;
    private volatile boolean stopped;

    private Download(String agent, File target, long limit, LinkToFile.Job job) {
        this.agent = agent;
        this.target = target;
        this.limit = limit;
        this.job = job;
    }

    /** Returns the address that worked. */
    static String fetch(String[] urls, String agent, File target, long limit, LinkToFile.Job job) throws Exception {
        Exception last = new IOException("No mirror");
        for (String url : urls) {
            try {
                new Download(agent, target, limit, job).fetch(url);
                return url;
            } catch (Exception e) {
                if (job.cancelled) throw e;
                last = e;
            }
        }
        throw last;
    }

    private void fetch(final String url) throws Exception {
        new RandomAccessFile(target, "rw").close();
        part(url, 0, PROBE - 1);
        if (received.get() >= total) return;
        ExecutorService pool = Executors.newFixedThreadPool(THREADS);
        try {
            List<Future<Void>> parts = new ArrayList<>();
            long step = Math.max(PROBE / 4, (total - PROBE) / THREADS + 1);
            for (long at = PROBE; at < total; at += step) {
                final long from = at, to = Math.min(at + step, total) - 1;
                parts.add(pool.submit(new Callable<Void>() {
                    @Override public Void call() throws Exception {
                        part(url, from, to);
                        return null;
                    }
                }));
            }
            for (Future<Void> part : parts) part.get();
        } finally {
            stopped = true;
            pool.shutdownNow();
        }
    }

    private void part(String url, long from, long to) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(5000);
        connection.setReadTimeout(12000);
        connection.setRequestProperty("User-Agent", agent);
        connection.setRequestProperty("Accept-Encoding", "identity");
        connection.setRequestProperty("Range", "bytes=" + from + "-" + to);
        if (url.contains("//i.pximg.net/")) connection.setRequestProperty("Referer", "https://www.pixiv.net/");
        try (RandomAccessFile out = new RandomAccessFile(target, "rw")) {
            int status = connection.getResponseCode();
            // A server that ignores ranges sends the whole file in answer to the first part.
            boolean whole = status == 200 && from == 0;
            if (status != 206 && !whole) throw new IOException("HTTP " + status);
            if (from == 0) {
                String range = connection.getHeaderField("Content-Range");
                total = whole ? connection.getContentLength() : Long.parseLong(range.substring(range.lastIndexOf('/') + 1).trim());
                if (total > limit) throw new IOException("ZIP too large");
                out.setLength(0);
            }
            long expected = whole ? total : Math.min(to + 1, total) - from, done = 0;
            out.seek(from);
            byte[] buffer = new byte[65536];
            InputStream in = connection.getInputStream();
            for (int count; (count = in.read(buffer)) >= 0; ) {
                if (job.cancelled || stopped) throw new IOException("Cancelled");
                done += count;
                if (from + done > limit) throw new IOException("ZIP too large");
                out.write(buffer, 0, count);
                long all = received.addAndGet(count);
                if (total > 0) job.progress = Math.min(1, all / (double) total);
            }
            if (expected >= 0 && done != expected) throw new IOException("Incomplete download");
        } finally {
            connection.disconnect();
        }
    }
}
