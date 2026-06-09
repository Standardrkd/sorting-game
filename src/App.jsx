import { useState, useEffect, useRef } from 'react'
import { Reorder, AnimatePresence, motion } from 'framer-motion'
import { RefreshCw, CheckCircle, XCircle, MousePointer2, Globe, WifiOff, Users, Trophy } from 'lucide-react'
import { io } from 'socket.io-client'
import './App.css'

function App() {
  const [tab, setTab] = useState('offline') // 'offline' or 'online'
  
  // Offline settings
  const [arraySize, setArraySize] = useState(10)
  const [minVal, setMinVal] = useState(1)
  const [maxVal, setMaxVal] = useState(100)
  const [sortOrder, setSortOrder] = useState('asc')
  
  // Shared game state
  const [items, setItems] = useState([])
  const [modalOpen, setModalOpen] = useState(false)
  const [modalContent, setModalContent] = useState(null) // { type: 'success'|'error'|'winner'|'loser'|'tie', message: '' }

  // Multi-select and Drag states
  const [selectedIds, setSelectedIds] = useState([])
  const [lastSelectedId, setLastSelectedId] = useState(null)
  const [draggingId, setDraggingId] = useState(null)
  const [moveCount, setMoveCount] = useState(0)
  const [initialItemsForDrag, setInitialItemsForDrag] = useState(null)
  const dragRef = useRef(false)

  // Online states
  const [socket, setSocket] = useState(null)
  const [roomCode, setRoomCode] = useState('')
  const [gameMode, setGameMode] = useState('moves') // 'speed' or 'moves'
  const [onlineState, setOnlineState] = useState('idle') // 'idle' | 'waiting' | 'playing' | 'waitingForOpponent' | 'finished'
  const startTimeRef = useRef(null)

  const generateArray = (size, min, max) => {
    const newItems = []
    for (let i = 0; i < size; i++) {
      const val = Math.floor(Math.random() * (max - min + 1)) + min
      newItems.push({
        id: crypto.randomUUID(),
        value: val
      })
    }
    setItems(newItems)
    resetGameStates()
  }

  const resetGameStates = () => {
    setSelectedIds([])
    setLastSelectedId(null)
    setMoveCount(0)
    setModalOpen(false)
    startTimeRef.current = Date.now()
  }

  // Initialize Socket
  useEffect(() => {
    const newSocket = io(`http://${window.location.hostname}:3001`, {
      autoConnect: false
    })
    setSocket(newSocket)

    newSocket.on('connect', () => console.log('Connected to server'))
    
    newSocket.on('gameStart', (data) => {
      // Server provided array
      setArraySize(data.arraySize)
      setMinVal(data.minVal)
      setMaxVal(data.maxVal)
      setSortOrder(data.sortOrder)
      setItems(data.items) // items already have id and value
      resetGameStates()
      setOnlineState('playing')
    })

    newSocket.on('waitingForOpponent', () => {
      setOnlineState('waiting')
    })

    newSocket.on('waitingForOpponentFinish', () => {
      setOnlineState('waitingForOpponent')
      setModalContent({
        type: 'success',
        title: '정답입니다!',
        message: '상대방이 끝날 때까지 기다리는 중입니다...'
      })
      setModalOpen(true)
    })

    newSocket.on('gameOver', (data) => {
      setOnlineState('finished')
      const amIWinner = data.winner === newSocket.id
      const isTie = data.winner === 'tie'
      
      const myResult = data.results.find(r => r.playerId === newSocket.id)
      const opResult = data.results.find(r => r.playerId !== newSocket.id)
      
      const stats = {
        me: myResult,
        opponent: opResult,
        reason: data.reason
      }

      if (isTie) {
        setModalContent({ type: 'tie', title: '무승부!', message: '두 플레이어의 성적이 동일합니다.', stats })
      } else if (amIWinner) {
        setModalContent({ type: 'winner', title: '승리!', message: `당신이 승리했습니다! (${data.reason === 'speed' ? '가장 빠름' : '최소 이동'})`, stats })
      } else {
        setModalContent({ type: 'loser', title: '패배...', message: `상대방이 승리했습니다. (${data.reason === 'speed' ? '더 빠름' : '더 적은 이동'})`, stats })
      }
      setModalOpen(true)
    })

    newSocket.on('opponentDisconnected', () => {
      if (onlineState !== 'idle') {
        alert('상대방과의 연결이 끊어졌습니다.')
        handleLeaveRoom()
      }
    })

    newSocket.on('error', (msg) => {
      alert(msg)
      handleLeaveRoom()
    })

    return () => newSocket.close()
  }, []) // Empty dependency array is mostly safe here as we use state setters

  // Offline generate
  useEffect(() => {
    if (tab === 'offline') {
      generateArray(arraySize, minVal, maxVal)
    }
  }, [tab])

  useEffect(() => {
    const handleGlobalPointerDown = (e) => {
      if (dragRef.current) return;
      if (!e.target.closest('.bar-wrapper') && !e.target.closest('.controls-panel') && !e.target.closest('.lobby-panel')) {
        setSelectedIds(prev => {
          if (prev.length > 0) setItems(curr => [...curr]);
          return [];
        });
        setLastSelectedId(null);
      }
    };
    document.addEventListener('pointerdown', handleGlobalPointerDown);
    return () => document.removeEventListener('pointerdown', handleGlobalPointerDown);
  }, []);

  const handleGenerateOffline = (e) => {
    e.preventDefault()
    if (minVal > maxVal) return alert("최소값이 최대값보다 클 수 없습니다.")
    if (arraySize < 2 || arraySize > 50) return alert("배열 크기는 2에서 50 사이로 설정해주세요.")
    generateArray(arraySize, minVal, maxVal)
  }

  const joinRoom = () => {
    if (!roomCode.trim()) return alert('방 코드를 입력해주세요.')
    socket.connect()
    socket.emit('joinRoom', { roomCode, mode: gameMode })
  }

  const handleLeaveRoom = () => {
    if (socket) socket.disconnect()
    setOnlineState('idle')
    setModalOpen(false)
  }

  const checkSorted = () => {
    let sorted = true
    for (let i = 0; i < items.length - 1; i++) {
      if (sortOrder === 'asc') {
        if (items[i].value > items[i+1].value) { sorted = false; break; }
      } else {
        if (items[i].value < items[i+1].value) { sorted = false; break; }
      }
    }

    if (sorted) {
      if (tab === 'online') {
        const timeMs = Date.now() - startTimeRef.current
        socket.emit('finishGame', { roomCode, mode: gameMode, moveCount, timeMs })
      } else {
        setModalContent({
          type: 'success',
          title: '정답입니다!',
          message: `${moveCount}번의 이동으로 완벽하게 정렬했습니다.`
        })
        setModalOpen(true)
      }
    } else {
      setModalContent({
        type: 'error',
        title: '틀렸습니다!',
        message: '아직 정렬되지 않은 항목이 있습니다.'
      })
      setModalOpen(true)
    }
  }

  const currentMax = Math.max(...items.map(i => i.value), 1)

  // Drag handlers
  const handleItemClick = (e, index, id) => {
    if (dragRef.current) return;
    if (e.ctrlKey || e.metaKey) {
      if (selectedIds.includes(id)) setSelectedIds(selectedIds.filter(sid => sid !== id));
      else { setSelectedIds([...selectedIds, id]); setLastSelectedId(id); }
    } else if (e.shiftKey && lastSelectedId !== null) {
      const lastIdIdx = items.findIndex(i => i.id === lastSelectedId);
      const currIdx = index;
      if (lastIdIdx !== -1) {
        const start = Math.min(lastIdIdx, currIdx);
        const end = Math.max(lastIdIdx, currIdx);
        const newSelectedIds = items.slice(start, end + 1).map(i => i.id);
        setSelectedIds(Array.from(new Set([...selectedIds, ...newSelectedIds])));
      }
    } else {
      if (selectedIds.includes(id) && selectedIds.length === 1) {
        setSelectedIds([]); setLastSelectedId(null);
      } else {
        setSelectedIds([id]); setLastSelectedId(id);
      }
    }
  }

  const handleReorder = (newItems) => setItems(newItems);

  const handleDragStart = (id) => {
    dragRef.current = true;
    setDraggingId(id);
    setInitialItemsForDrag(items);
    if (!selectedIds.includes(id)) {
      setSelectedIds([id]); setLastSelectedId(id);
    }
  }

  const handleDragEnd = () => {
    let finalItems = [...items];
    if (draggingId && selectedIds.includes(draggingId) && selectedIds.length > 1) {
      const dropIndex = items.findIndex(i => i.id === draggingId);
      if (dropIndex !== -1) {
        const sourceItems = initialItemsForDrag || items;
        const selectedItems = sourceItems.filter(i => selectedIds.includes(i.id));
        const newItems = items.filter(i => !selectedIds.includes(i.id));
        
        let insertAfterId = null;
        for (let i = dropIndex - 1; i >= 0; i--) {
          if (!selectedIds.includes(items[i].id)) {
            insertAfterId = items[i].id; break;
          }
        }
        
        let newDropIndex = 0;
        if (insertAfterId) {
          newDropIndex = newItems.findIndex(i => i.id === insertAfterId) + 1;
        }
        
        newItems.splice(newDropIndex, 0, ...selectedItems);
        finalItems = newItems;
        setItems(newItems);
      }
    }
    
    setDraggingId(null);
    setTimeout(() => { dragRef.current = false; }, 100);

    if (initialItemsForDrag) {
      const isOrderChanged = JSON.stringify(finalItems) !== JSON.stringify(initialItemsForDrag);
      if (isOrderChanged) setMoveCount(c => c + 1);
    }
  }

  const isMultiDrag = draggingId && selectedIds.includes(draggingId) && selectedIds.length > 1;

  return (
    <div className="app-container">
      <header className="header">
        <h1>Sort It Out!</h1>
        <p>마우스로 막대를 드래그하여 올바르게 정렬해보세요.</p>
        
        <div className="tab-switcher">
          <button className={`tab-btn ${tab === 'offline' ? 'active' : ''}`} onClick={() => setTab('offline')}>
            <WifiOff size={18} /> 오프라인 연습
          </button>
          <button className={`tab-btn ${tab === 'online' ? 'active' : ''}`} onClick={() => setTab('online')}>
            <Globe size={18} /> 온라인 대결
          </button>
        </div>
      </header>

      {tab === 'offline' && (
        <form className="controls-panel" onSubmit={handleGenerateOffline}>
          <div className="control-group">
            <label>배열 크기 (2~50)</label>
            <input type="number" value={arraySize} onChange={(e) => setArraySize(Number(e.target.value))} min={2} max={50} />
          </div>
          <div className="control-group">
            <label>최소값</label>
            <input type="number" value={minVal} onChange={(e) => setMinVal(Number(e.target.value))} />
          </div>
          <div className="control-group">
            <label>최대값</label>
            <input type="number" value={maxVal} onChange={(e) => setMaxVal(Number(e.target.value))} />
          </div>
          <div className="control-group">
            <label>정렬 기준</label>
            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
              <option value="asc">오름차순 (작은 수 ➔ 큰 수)</option>
              <option value="desc">내림차순 (큰 수 ➔ 작은 수)</option>
            </select>
          </div>
          <button type="submit" className="btn" style={{ marginTop: 'auto' }}>
            <RefreshCw size={18} /> 새로 생성
          </button>
        </form>
      )}

      {tab === 'online' && onlineState === 'idle' && (
        <div className="lobby-panel controls-panel" style={{ justifyContent: 'center' }}>
          <div className="control-group" style={{ flex: 'none', width: '200px' }}>
            <label>비밀 방 코드</label>
            <input value={roomCode} onChange={e => setRoomCode(e.target.value)} placeholder="코드를 입력하세요" />
          </div>
          <div className="control-group" style={{ flex: 'none', width: '250px' }}>
            <label>승리 조건 (모드)</label>
            <select value={gameMode} onChange={e => setGameMode(e.target.value)}>
              <option value="speed">스피드전 (먼저 완성)</option>
              <option value="moves">효율전 (최소 이동 횟수)</option>
            </select>
          </div>
          <button className="btn" onClick={joinRoom} style={{ marginTop: 'auto' }}>
            <Users size={18} /> 대결 시작
          </button>
        </div>
      )}

      {tab === 'online' && onlineState === 'waiting' && (
        <div className="waiting-screen">
          <div className="loader"></div>
          <h2>상대방을 기다리는 중...</h2>
          <p>방 코드: {roomCode}</p>
          <button className="btn" onClick={handleLeaveRoom} style={{ marginTop: '1rem', background: '#ef4444' }}>취소</button>
        </div>
      )}

      {((tab === 'offline') || (tab === 'online' && (onlineState === 'playing' || onlineState === 'waitingForOpponent' || onlineState === 'finished'))) && (
        <>
          <div className="status-panel">
            <div className="instructions">
              💡 Ctrl(Cmd) 또는 Shift 키를 누르고 클릭하여 여러 원소를 선택할 수 있습니다.
            </div>
            <div className="move-count-panel">
              {tab === 'online' && <span style={{ marginRight: '1rem', color: '#10b981', fontWeight: 'bold' }}>온라인 대결 중 ({gameMode === 'speed' ? '스피드전' : '효율전'})</span>}
              <span style={{ marginRight: '1rem', background: 'rgba(99, 102, 241, 0.2)', border: '1px solid var(--accent-color)', color: 'var(--text-primary)', padding: '4px 10px', borderRadius: '6px', fontWeight: 'bold' }}>
                목표: {sortOrder === 'asc' ? '오름차순 (작은수➔큰수)' : '내림차순 (큰수➔작은수)'}
              </span>
              <MousePointer2 size={20} className="icon-accent" />
              <span>이동 횟수:</span>
              <span className="move-count-value">{moveCount}</span>
            </div>
          </div>

          <motion.main className="workspace" layoutScroll>
            <Reorder.Group 
              axis="x" 
              values={items} 
              onReorder={handleReorder} 
              className="chart-container"
              style={{ 
                listStyleType: 'none', 
                margin: 0, 
                padding: 0,
                gap: arraySize > 30 ? '2px' : arraySize > 15 ? '4px' : '8px'
              }}
            >
              {items.map((item) => {
                const index = items.findIndex(i => i.id === item.id);
                const isSelected = selectedIds.includes(item.id);
                const isPlaceholder = isMultiDrag && draggingId === item.id;
                const isHidden = isMultiDrag && isSelected && item.id !== draggingId;

                return (
                  <Reorder.Item 
                    key={item.id} 
                    value={item} 
                    className={`bar-wrapper ${isSelected ? 'selected' : ''}`}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ 
                      opacity: 1, 
                      y: 0, 
                      scale: 1, 
                      boxShadow: "0 0 0 rgba(0,0,0,0)", 
                      zIndex: 0 
                    }}
                    exit={{ opacity: 0, scale: 0.8 }}
                    style={{
                      opacity: isHidden ? 0.3 : 1,
                      filter: isHidden ? 'grayscale(80%)' : 'none',
                      pointerEvents: onlineState === 'waitingForOpponent' || onlineState === 'finished' ? 'none' : 'auto'
                    }}
                    whileDrag={{ 
                      scale: 1.05, 
                      zIndex: 10,
                      boxShadow: "0 10px 20px rgba(0,0,0,0.3)" 
                    }}
                    onDragStart={() => handleDragStart(item.id)}
                    onDragEnd={handleDragEnd}
                    onClick={(e) => handleItemClick(e, index, item.id)}
                  >
                    <div 
                      className="bar" 
                      style={{ height: `${(item.value / currentMax) * 100}%` }}
                    >
                      {arraySize <= 25 && <span className="bar-value">{item.value}</span>}
                      <div 
                        className="multi-drag-badge"
                        style={{ 
                          opacity: isPlaceholder ? 1 : 0,
                          transform: isPlaceholder ? 'scale(1)' : 'scale(0.8)',
                          transition: 'all 0.2s ease',
                          pointerEvents: 'none'
                        }}
                      >
                        {selectedIds.length > 0 ? selectedIds.length : ''}
                      </div>
                    </div>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          </motion.main>

          {onlineState !== 'waitingForOpponent' && onlineState !== 'finished' && (
            <button className="btn btn-submit" onClick={checkSorted}>
              <CheckCircle size={22} />
              정렬 확인하기
            </button>
          )}
        </>
      )}

      <AnimatePresence>
        {modalOpen && modalContent && (
          <motion.div 
            className="modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setModalOpen(false)}
          >
            <motion.div 
              className="modal"
              initial={{ scale: 0.8, y: 50 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.8, y: 50 }}
              onClick={e => e.stopPropagation()}
            >
              {modalContent.type === 'success' && <CheckCircle size={64} className="icon-success" style={{ margin: '0 auto' }} />}
              {modalContent.type === 'error' && <XCircle size={64} className="icon-error" style={{ margin: '0 auto' }} />}
              {modalContent.type === 'winner' && <Trophy size={64} className="icon-accent" style={{ margin: '0 auto' }} />}
              {modalContent.type === 'loser' && <XCircle size={64} className="icon-error" style={{ margin: '0 auto' }} />}
              {modalContent.type === 'tie' && <Users size={64} className="icon-accent" style={{ margin: '0 auto' }} />}
              
              <h2>{modalContent.title}</h2>
              <p>{modalContent.message}</p>
              
              {modalContent.stats && (
                <div className="stats-comparison">
                  <div className="stat-box">
                    <h4>나의 기록</h4>
                    {modalContent.stats.me ? (
                       <p>{modalContent.stats.me.moveCount}번 이동<br/>{(modalContent.stats.me.timeMs / 1000).toFixed(1)}초</p>
                    ) : <p style={{color: '#94a3b8'}}>미완성</p>}
                  </div>
                  <div className="vs">VS</div>
                  <div className="stat-box">
                    <h4>상대 기록</h4>
                    {modalContent.stats.opponent ? (
                       <p>{modalContent.stats.opponent.moveCount}번 이동<br/>{(modalContent.stats.opponent.timeMs / 1000).toFixed(1)}초</p>
                    ) : <p style={{color: '#94a3b8'}}>미완성</p>}
                  </div>
                </div>
              )}
              
              <button className="btn" style={{ width: '100%', marginTop: '1rem' }} onClick={() => {
                setModalOpen(false)
                if (modalContent.type === 'winner' || modalContent.type === 'loser' || modalContent.type === 'tie') {
                  handleLeaveRoom() // Go back to lobby
                }
              }}>
                확인
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default App
