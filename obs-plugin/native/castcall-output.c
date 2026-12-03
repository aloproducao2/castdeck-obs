#include <obs-module.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <process.h>
#include <tlhelp32.h>

OBS_DECLARE_MODULE()

#define CASTCALL_AUDIO_PORT 4391

struct castcall_out {
	obs_output_t *output;
	SOCKET sock;
	struct sockaddr_in dest;
	uint64_t video_frames;
	uint64_t audio_frames;
	uint32_t w, h;
	char *cmd;
};

static const char *castcall_name(void *type_data)
{
	UNUSED_PARAMETER(type_data);
	return "CastCall (retorno PGM)";
}

static wchar_t *widen(const char *s)
{
	int n = MultiByteToWideChar(CP_UTF8, 0, s, -1, NULL, 0);
	wchar_t *w = bmalloc((size_t)n * sizeof(wchar_t));
	MultiByteToWideChar(CP_UTF8, 0, s, -1, w, n);
	return w;
}

static HANDLE make_pipe(const char *name)
{
	wchar_t *w = widen(name);
	HANDLE h = CreateNamedPipeW(w, PIPE_ACCESS_DUPLEX, PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT,
				   1, 4 * 1024 * 1024, 4 * 1024 * 1024, 3000, NULL);
	bfree(w);
	return h;
}

static HANDLE open_write(const char *name)
{
	wchar_t *w = widen(name);
	HANDLE h = CreateFileW(w, GENERIC_WRITE, 0, NULL, OPEN_EXISTING, 0, NULL);
	bfree(w);
	return h;
}

static void *castcall_create(obs_data_t *settings, obs_output_t *output)
{
	struct castcall_out *d = bzalloc(sizeof(*d));
	d->output = output;
	d->sock = INVALID_SOCKET;
	UNUSED_PARAMETER(settings);
	return d;
}

static void castcall_destroy(void *data)
{
	struct castcall_out *d = data;
	if (d->sock != INVALID_SOCKET) closesocket(d->sock);
	if (d->cmd) bfree(d->cmd);
	bfree(d);
}

static void castcall_update(void *data, obs_data_t *settings)
{
	struct castcall_out *d = data;
	UNUSED_PARAMETER(settings);
	if (d->cmd) bfree(d->cmd);
	d->cmd = bstrdup("audio-udp");
}

static bool castcall_start(void *data)
{
	struct castcall_out *d = data;
	video_t *video = obs_get_video();
	const struct video_output_info *vi = video ? video_output_get_info(video) : NULL;
	audio_t *audio = obs_get_audio();
	const struct audio_output_info *ai = audio ? audio_output_get_info(audio) : NULL;
	if (!vi || !ai) return false;

	// O vídeo do PGM sai pela câmera virtual do OBS. O plugin envia somente o
	// áudio do programa por UDP local para o servidor montar o retorno.
	struct audio_convert_info aci = {0};
	aci.format = AUDIO_FORMAT_FLOAT_PLANAR;
	aci.samples_per_sec = 48000;
	aci.speakers = SPEAKERS_STEREO;
	obs_output_set_audio_conversion(d->output, &aci);

	d->w = vi->width;
	d->h = vi->height;
	d->sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
	if (d->sock == INVALID_SOCKET) {
		blog(LOG_ERROR, "[castcall] não foi possível criar socket UDP de áudio");
		return false;
	}
	memset(&d->dest, 0, sizeof(d->dest));
	d->dest.sin_family = AF_INET;
	d->dest.sin_port = htons(CASTCALL_AUDIO_PORT);
	inet_pton(AF_INET, "127.0.0.1", &d->dest.sin_addr);

	obs_output_begin_data_capture(d->output, 0);
	blog(LOG_INFO, "[castcall] áudio do PGM -> udp://127.0.0.1:%d (vídeo pela câmera virtual)", CASTCALL_AUDIO_PORT);
	return true;
}

static void castcall_stop(void *data, uint64_t ts)
{
	UNUSED_PARAMETER(ts);
	struct castcall_out *d = data;
	obs_output_end_data_capture(d->output);
	if (d->sock != INVALID_SOCKET) { closesocket(d->sock); d->sock = INVALID_SOCKET; }
	blog(LOG_INFO, "[castcall] retorno encerrado (video=%llu audio=%llu)", (unsigned long long)d->video_frames, (unsigned long long)d->audio_frames);
}

static void castcall_raw_video(void *data, struct video_data *frame)
{
	struct castcall_out *d = data;
	UNUSED_PARAMETER(frame);
	if (d) d->video_frames++;
}

static void castcall_raw_audio(void *data, struct audio_data *frames)
{
	struct castcall_out *d = data;
	if (!frames || d->sock == INVALID_SOCKET) return;
	uint32_t n = frames->frames;
	float *left = (float *)frames->data[0];
	float *right = (float *)frames->data[1];
	if (!left || !right) return;
	float *inter = bmalloc((size_t)n * 2 * sizeof(float));
	for (uint32_t i = 0; i < n; i++) {
		inter[i * 2] = left[i];
		inter[i * 2 + 1] = right[i];
	}
	sendto(d->sock, (const char *)inter, (int)(n * 2 * sizeof(float)), 0, (struct sockaddr *)&d->dest, sizeof(d->dest));
	bfree(inter);
	d->audio_frames += n;
}

static void castcall_defaults(obs_data_t *settings)
{
	obs_data_set_default_string(settings, "url", "rtmp://127.0.0.1:1935/castcall");
	obs_data_set_default_string(settings, "ffmpeg", "ffmpeg.exe");
}

static obs_properties_t *castcall_properties(void *data)
{
	UNUSED_PARAMETER(data);
	obs_properties_t *p = obs_properties_create();
	obs_properties_add_text(p, "url", "Destino RTMP (MediaMTX)", OBS_TEXT_DEFAULT);
	obs_properties_add_text(p, "ffmpeg", "Caminho do FFmpeg", OBS_TEXT_DEFAULT);
	return p;
}

static struct obs_output_info castcall_output_info = {
	.id = "castcall_output",
	.flags = OBS_OUTPUT_VIDEO | OBS_OUTPUT_AUDIO,
	.get_name = castcall_name,
	.create = castcall_create,
	.destroy = castcall_destroy,
	.update = castcall_update,
	.start = castcall_start,
	.stop = castcall_stop,
	.raw_video = castcall_raw_video,
	.raw_audio = castcall_raw_audio,
	.get_defaults = castcall_defaults,
	.get_properties = castcall_properties,
	.protocols = "CastCall",
};


static void kill_castcall_processes(void)
{
	HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
	if (snap == INVALID_HANDLE_VALUE)
		return;
	PROCESSENTRY32W pe;
	pe.dwSize = sizeof(pe);
	if (Process32FirstW(snap, &pe)) {
		do {
			if (pe.th32ProcessID == GetCurrentProcessId())
				continue;
			HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE, FALSE, pe.th32ProcessID);
			if (!h)
				continue;
			WCHAR path[MAX_PATH * 2];
			DWORD len = (DWORD)(sizeof(path) / sizeof(path[0]));
			if (QueryFullProcessImageNameW(h, 0, path, &len)) {
				WCHAR lower[MAX_PATH * 2];
				lstrcpynW(lower, path, MAX_PATH * 2);
				CharLowerBuffW(lower, lstrlenW(lower));
				const BOOL isCastCallDir = wcsstr(lower, L"\\castcall\\") != NULL;
				const BOOL isTarget = wcsstr(lower, L"castcall-server.exe") || wcsstr(lower, L"castdeck-server.exe") ||
						      wcsstr(lower, L"mediamtx.exe") || wcsstr(lower, L"cloudflared.exe") || wcsstr(lower, L"ffmpeg.exe");
				if (isCastCallDir && isTarget)
					TerminateProcess(h, 0);
			}
			CloseHandle(h);
		} while (Process32NextW(snap, &pe));
	}
	CloseHandle(snap);
}

static HANDLE server_job = NULL;

static void ensure_server_job(void)
{
	if (server_job)
		return;
	server_job = CreateJobObjectW(NULL, NULL);
	if (!server_job)
		return;
	JOBOBJECT_EXTENDED_LIMIT_INFORMATION jeli = {0};
	jeli.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
	SetInformationJobObject(server_job, JobObjectExtendedLimitInformation, &jeli, sizeof(jeli));
}

static void start_castdeck_server(void)
{
	WCHAR script[MAX_PATH * 2] = L"";
	const WCHAR *env = _wgetenv(L"CASTDECK_SERVER");
	if (env && *env) {
		lstrcpynW(script, env, MAX_PATH * 2);
	} else {
		WCHAR pf[MAX_PATH] = L"";
		if (GetEnvironmentVariableW(L"ProgramFiles", pf, MAX_PATH)) {
			_snwprintf_s(script, MAX_PATH * 2, _TRUNCATE, L"%s\\CastCall\\castdeck-obs.cmd", pf);
		}
	}
	if (!*script || GetFileAttributesW(script) == INVALID_FILE_ATTRIBUTES)
		return;
	WCHAR comspec[MAX_PATH] = L"";
	GetEnvironmentVariableW(L"ComSpec", comspec, MAX_PATH);
	if (!*comspec) lstrcpyW(comspec, L"cmd.exe");
	STARTUPINFOW si = {0};
	si.cb = sizeof(si);
	PROCESS_INFORMATION pi = {0};
	WCHAR cmdline[MAX_PATH * 2 + 64];
	_snwprintf_s(cmdline, MAX_PATH * 2 + 64, _TRUNCATE, L"/c \"\"%s\"\"", script);
	ensure_server_job();
	if (CreateProcessW(comspec, cmdline, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi)) {
		/* O servidor (e os filhos) herdam o job. Se o OBS fechar de qualquer
		   forma, o job fecha e o Windows encerra o servidor. */
		if (server_job)
			AssignProcessToJobObject(server_job, pi.hProcess);
		CloseHandle(pi.hThread);
		CloseHandle(pi.hProcess);
		blog(LOG_INFO, "[castcall] CastDeck iniciado junto do OBS");
	} else {
		blog(LOG_ERROR, "[castcall] não foi possível iniciar o CastDeck");
	}
}

static obs_output_t *auto_output = NULL;
static int auto_tries = 0;
static float auto_wait = 0.0f;
static float auto_last_try = 0.0f;

static void castcall_auto_tick(void *param, float seconds)
{
	UNUSED_PARAMETER(param);
	if (auto_output && obs_output_active(auto_output)) {
		obs_remove_tick_callback(castcall_auto_tick, NULL);
		return;
	}
	// Espera o OBS terminar de inicializar e o MediaMTX do CastCall subir.
	auto_wait += seconds > 0.0f ? seconds : 0.0f;
	if (auto_wait < 3.0f)
		return;
	if (auto_wait > 25.0f) {
		blog(LOG_WARNING, "[castcall] retorno automático desistiu após %.1f s", auto_wait);
		obs_remove_tick_callback(castcall_auto_tick, NULL);
		return;
	}
	if (auto_wait - auto_last_try < 0.75f)
		return;
	auto_last_try = auto_wait;
	auto_tries++;
	if (!obs_get_video() || !obs_get_audio())
		return;
	obs_data_t *settings = obs_data_create();
	obs_data_set_string(settings, "url", "rtmp://127.0.0.1:1935/castcall");
	char ff[MAX_PATH] = "ffmpeg.exe";
	const char *pf = getenv("ProgramFiles");
	if (pf) {
		char tryPath[MAX_PATH];
		snprintf(tryPath, sizeof(tryPath), "%s\\CastCall\\ffmpeg.exe", pf);
		if (GetFileAttributesA(tryPath) != INVALID_FILE_ATTRIBUTES)
			strncpy(ff, tryPath, sizeof(ff) - 1);
	}
	obs_data_set_string(settings, "ffmpeg", ff);
	auto_output = obs_output_create("castcall_output", "CastCall PGM", settings, NULL);
	obs_data_release(settings);
	if (!auto_output)
		return;
	if (obs_output_start(auto_output)) {
		blog(LOG_INFO, "[castcall] retorno PGM automático iniciado");
		obs_remove_tick_callback(castcall_auto_tick, NULL);
	} else {
		const char *err = obs_output_get_last_error(auto_output);
		blog(LOG_WARNING, "[castcall] retorno automático falhou (tentativa %d): %s", auto_tries, err ? err : "sem detalhe");
		obs_output_release(auto_output);
		auto_output = NULL;
	}
}

bool obs_module_load(void)
{
	WSADATA wsa;
	if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0)
		blog(LOG_WARNING, "[castcall] WSAStartup falhou");
	kill_castcall_processes();
	start_castdeck_server();
	obs_register_output(&castcall_output_info);
	/* O retorno PGM antigo (UDP 4391) não é usado pela integração CastDeck.
	   Só inicia se pedido explicitamente; evita corrida no shutdown do OBS. */
	const char *autostart = getenv("CASTCALL_AUTOSTART");
	if (autostart && autostart[0] == '1')
		obs_add_tick_callback(castcall_auto_tick, NULL);
	blog(LOG_INFO, "[castcall] módulo carregado");
	return true;
}

void obs_module_unload(void)
{
	obs_remove_tick_callback(castcall_auto_tick, NULL);
	if (auto_output) {
		obs_output_stop(auto_output);
		/* Espera o thread de captura de áudio terminar antes de destruir o
		   output; soltar durante o obs_shutdown causava crash (c0000005). */
		for (int i = 0; i < 200 && obs_output_active(auto_output); i++)
			Sleep(5);
		if (obs_output_active(auto_output))
			obs_output_force_stop(auto_output);
		obs_output_release(auto_output);
		auto_output = NULL;
	}
	kill_castcall_processes();
	if (server_job) {
		CloseHandle(server_job);
		server_job = NULL;
	}
	WSACleanup();
	blog(LOG_INFO, "[castcall] processos encerrados ao fechar o OBS");
}
