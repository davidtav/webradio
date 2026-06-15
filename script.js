const RADIO_BROWSER_BASE_URL = 'https://de1.api.radio-browser.info/json';
const DEFAULT_COVER = './favicom.svg';

const musicNameEl = document.querySelector('.music-name');
const musicImageEl = document.getElementById('music-image');
const btnLoad = document.getElementById('btn-load');
const btnPlay = document.getElementById('btn-play');
const btnPrev = document.getElementById('btn-prev');
const btnNext = document.getElementById('btn-next');
const volumeRange = document.getElementById('volume-range');
const searchInput = document.getElementById('search-input');
const countrySelect = document.getElementById('country-select');
const stateSelect = document.getElementById('state-select');
const currentStatusEl = document.getElementById('current-time');
const streamInfoEl = document.getElementById('duration');
const stationListEl = document.querySelector('.music-list');

const audio = new Audio();
audio.volume = Number(volumeRange.value) / 100;

let stations = [];
let currentIndex = -1;
let emptyMessage = 'Nenhuma radio encontrada';

function sanitize(text) {
  const div = document.createElement('div');
  div.textContent = text || '';
  return div.innerHTML;
}

function setStatus(status, detail = '') {
  currentStatusEl.innerText = status;
  streamInfoEl.innerText = detail;
}

function getStationStream(station) {
  return station.url_resolved || station.url;
}

function normalizeText(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getSelectedStateName() {
  return stateSelect.selectedOptions[0]?.dataset.state || '';
}

function getSearchTerms(searchTerm) {
  const term = searchTerm.trim();
  if (!term) return [''];

  const compact = term.replace(/\s+/g, '');
  const spacedFm = compact.replace(/(\d)(fm)$/i, '$1 FM');
  const onlyNumbers = compact.match(/\d+([,.]\d+)?/)?.[0]?.replace(',', '.') || '';

  return [...new Set([term, compact, spacedFm, onlyNumbers].filter(Boolean))];
}

function matchesSelectedCountry(station) {
  return !countrySelect.value || station.countrycode === countrySelect.value;
}

function matchesSelectedState(station) {
  if (!stateSelect.value || (countrySelect.value && countrySelect.value !== 'BR')) {
    return true;
  }

  const stationState = normalizeText(station.state);
  const selectedState = normalizeText(getSelectedStateName());
  const selectedUf = normalizeText(stateSelect.value);
  const isoState = normalizeText(station.iso_3166_2);

  return stationState === selectedState || stationState === selectedUf || isoState.endsWith(`-${selectedUf}`);
}

async function fetchStationsByTerm(searchTerm) {
  const params = new URLSearchParams({
    hidebroken: 'true',
    is_https: 'true',
    limit: '50',
    order: 'clickcount',
    reverse: 'true',
  });

  if (searchTerm) params.set('name', searchTerm);
  if (countrySelect.value) params.set('countrycode', countrySelect.value);
  if (!searchTerm && stateSelect.value && (!countrySelect.value || countrySelect.value === 'BR')) {
    params.set('state', getSelectedStateName());
  }

  const response = await fetch(`${RADIO_BROWSER_BASE_URL}/stations/search?${params}`);
  if (!response.ok) throw new Error('Falha ao buscar radios');

  return response.json();
}

function uniqueStations(items) {
  const seen = new Set();

  return items.filter((station) => {
    const key = station.stationuuid || getStationStream(station);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function updateStationInfo(station, isPlaying = false) {
  musicNameEl.innerText = station?.name || 'Selecione uma radio';
  musicImageEl.src = station?.favicon || DEFAULT_COVER;
  musicImageEl.onerror = () => {
    musicImageEl.src = DEFAULT_COVER;
  };

  const codec = station?.codec || 'stream';
  const bitrate = station?.bitrate ? `${station.bitrate}kbps` : 'live';
  setStatus(isPlaying ? 'LIVE' : 'READY', `${codec} ${bitrate}`.toUpperCase());
}

function renderStations() {
  if (!stations.length) {
    stationListEl.innerHTML = `
      <tr>
        <td colspan="2">${sanitize(emptyMessage)}</td>
      </tr>
    `;
    return;
  }

  stationListEl.innerHTML = stations
    .map((station, index) => {
      const status = index === currentIndex && !audio.paused ? 'tocando' : 'online';
      const name = station.name || station.url_resolved || station.url || 'Radio sem nome';

      return `
        <tr data-index="${index}">
          <td title="${sanitize(name)}">${sanitize(name)}</td>
          <td>${status}</td>
        </tr>
      `;
    })
    .join('');
}

async function loadStations() {
  const searchTerm = searchInput.value.trim();
  const searchTerms = getSearchTerms(searchTerm);

  btnLoad.disabled = true;
  btnLoad.innerText = 'Loading...';
  setStatus('SEARCH', 'RADIO');

  try {
    const results = await Promise.all(searchTerms.map(fetchStationsByTerm));
    const data = uniqueStations(results.flat());

    stations = data
      .filter((station) => Boolean(getStationStream(station)))
      .filter(matchesSelectedCountry)
      .filter(matchesSelectedState)
      .slice(0, 25);

    currentIndex = stations.length ? 0 : -1;
    emptyMessage = searchTerm
      ? `Nenhuma radio encontrada para "${searchTerm}"`
      : 'Nenhuma radio encontrada';

    renderStations();
    updateStationInfo(stations[currentIndex], false);
    btnPlay.disabled = !stations.length;
    btnPrev.disabled = !stations.length;
    btnNext.disabled = !stations.length;
  } catch (error) {
    console.error(error);
    stations = [];
    currentIndex = -1;
    renderStations();
    setStatus('ERROR', 'TRY AGAIN');
  } finally {
    btnLoad.disabled = false;
    btnLoad.innerText = 'Buscar radios';
  }
}

async function playStation(index) {
  if (!stations.length) return;

  currentIndex = (index + stations.length) % stations.length;
  const station = stations[currentIndex];
  const streamUrl = getStationStream(station);

  if (audio.src !== streamUrl) {
    audio.src = streamUrl;
  }

  setStatus('TUNING', '...');

  try {
    await audio.play();
    btnPlay.innerText = 'Pause';
    updateStationInfo(station, true);
    renderStations();
  } catch (error) {
    console.error(error);
    setStatus('ERROR', 'STREAM');
  }
}

function togglePlay() {
  if (!stations.length) return;

  if (audio.paused) {
    playStation(currentIndex === -1 ? 0 : currentIndex);
    return;
  }

  audio.pause();
  btnPlay.innerText = 'Play';
  updateStationInfo(stations[currentIndex], false);
  renderStations();
}

btnLoad.addEventListener('click', loadStations);
btnPlay.addEventListener('click', togglePlay);
btnNext.addEventListener('click', () => playStation(currentIndex + 1));
btnPrev.addEventListener('click', () => playStation(currentIndex - 1));

countrySelect.addEventListener('change', () => {
  stateSelect.disabled = countrySelect.value !== '' && countrySelect.value !== 'BR';
  if (stateSelect.disabled) stateSelect.value = '';
});

volumeRange.addEventListener('input', (event) => {
  audio.volume = Number(event.target.value) / 100;
});

stationListEl.addEventListener('click', (event) => {
  const row = event.target.closest('tr[data-index]');
  if (!row) return;
  playStation(Number(row.dataset.index));
});

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') loadStations();
});

audio.addEventListener('playing', () => {
  btnPlay.innerText = 'Pause';
  updateStationInfo(stations[currentIndex], true);
  renderStations();
});

audio.addEventListener('pause', () => {
  btnPlay.innerText = 'Play';
});

audio.addEventListener('error', () => {
  setStatus('ERROR', 'STREAM');
});

loadStations();
