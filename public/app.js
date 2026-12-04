const basics = document.querySelector('#basics')
const roster = document.querySelector('#roster')
const done = document.querySelector('#done')
const errorBox = document.querySelector('#error')
const cards = document.querySelector('#cards')
const sourceNote = document.querySelector('#source-note')
const form = document.querySelector('#basics-form')

let tools = []
let draft = null

function showError(message) {
  errorBox.hidden = !message
  errorBox.textContent = message || ''
}

function setStep(step) {
  for (const item of document.querySelectorAll('.steps li')) {
    item.classList.toggle('on', item.dataset.step === String(step))
  }
  basics.hidden = step !== 1
  roster.hidden = step !== 2
  done.hidden = step !== 3
}

async function loadTools() {
  const response = await fetch('/api/factory/tools')
  const body = await response.json()
  tools = body.tools || []
}

function namesFrom(text, count) {
  const lines = text.split(/\r?\n/)
  const names = []
  for (let i = 0; i < count; i++) names.push((lines[i] || '').trim())
  return names
}

function card(agent, index) {
  const wrap = document.createElement('article')
  wrap.className = 'card'
  wrap.innerHTML = `
    <h2>Agent ${index + 1}</h2>
    <label>Name <input name="name" maxlength="60" required></label>
    <label>Role <input name="role" maxlength="80" required></label>
    <label>Goals <textarea name="goals" rows="3" maxlength="500" required></textarea></label>
    <fieldset>
      <legend>Tools</legend>
      <div class="tools"></div>
    </fieldset>
  `
  wrap.querySelector('[name="name"]').value = agent.name
  wrap.querySelector('[name="role"]').value = agent.role
  wrap.querySelector('[name="goals"]').value = agent.goals
  const box = wrap.querySelector('.tools')
  for (const tool of tools) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.value = tool.name
    input.checked = agent.tools.includes(tool.name)
    label.append(input, document.createTextNode(tool.name))
    if (tool.risk === 'approval') {
      const pill = document.createElement('span')
      pill.className = 'risk'
      pill.textContent = 'approval'
      label.append(pill)
    }
    box.append(label)
  }
  return wrap
}

function renderRoster() {
  sourceNote.textContent = `${draft.note} Prefix: ${draft.prefix}.`
  cards.replaceChildren()
  draft.agents.forEach((agent, index) => cards.append(card(agent, index)))
}

function readRoster() {
  return [...cards.querySelectorAll('.card')].map((cardEl) => ({
    name: cardEl.querySelector('[name="name"]').value.trim(),
    role: cardEl.querySelector('[name="role"]').value.trim(),
    goals: cardEl.querySelector('[name="goals"]').value.trim(),
    tools: [...cardEl.querySelectorAll('.tools input:checked')].map((input) => input.value)
  }))
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  showError('')
  const data = new FormData(form)
  const button = form.querySelector('button')
  button.disabled = true
  try {
    const response = await fetch('/api/factory/propose', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        businessName: String(data.get('businessName') || ''),
        businessModel: String(data.get('businessModel') || ''),
        goals: String(data.get('goals') || ''),
        agentCount: Number(data.get('agentCount')),
        agentNames: namesFrom(String(data.get('agentNames') || ''), Number(data.get('agentCount')))
      })
    })
    const body = await response.json()
    if (!response.ok) throw new Error(body.error || 'Could not draft a roster')
    draft = body
    renderRoster()
    setStep(2)
  } catch (error) {
    showError(error.message)
  } finally {
    button.disabled = false
  }
})

document.querySelector('#back').addEventListener('click', () => {
  showError('')
  setStep(1)
})

document.querySelector('#download').addEventListener('click', async () => {
  showError('')
  const button = document.querySelector('#download')
  button.disabled = true
  try {
    const data = new FormData(form)
    const response = await fetch('/api/factory/export', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        businessName: String(data.get('businessName') || ''),
        businessModel: String(data.get('businessModel') || ''),
        goals: String(data.get('goals') || ''),
        source: draft.source,
        agents: readRoster()
      })
    })
    if (!response.ok) {
      const body = await response.json()
      throw new Error(body.error || 'Could not build the zip')
    }
    const blob = await response.blob()
    const prefix = draft.prefix || 'workspace'
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${prefix}-workspace.zip`
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 1500)
    setStep(3)
  } catch (error) {
    showError(error.message)
  } finally {
    button.disabled = false
  }
})

document.querySelector('#again').addEventListener('click', () => {
  showError('')
  setStep(1)
})

loadTools().catch((error) => showError(error.message))
