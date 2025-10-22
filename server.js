require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const fetch = require('node-fetch'); 
const { createClient } = require('@supabase/supabase-js');

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: '2mb' }));

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);

function montarPrompt(dados) {
  return `
Você é um assistente pedagógico que cria planos de aula alinhados à BNCC.
Retorne SOMENTE um JSON com este formato:
{
 "introducao_ludica": "",
 "objetivo_bncc": {"codigo": "", "descricao": ""},
 "etapas": [{"ordem":1,"titulo":"","descricao":"","tempo_min":0}],
 "rubrica_avaliacao":[{"criterio":"","nivel_4":"","nivel_3":"","nivel_2":"","nivel_1":""}],
 "observacoes_professor": ""
}

Dados recebidos: ${JSON.stringify(dados)}
`.trim();
}

async function chamarGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${process.env.GEMINI_MODEL}:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const resposta = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  const json = await resposta.json();
  return json;
}

app.post('/gerar-plano', async (req, res) => {
  const dados = req.body;

  if (!dados.titulo || !dados.disciplina)
    return res.status(400).json({ erro: 'Título e disciplina são obrigatórios' });

  try {
    const prompt = montarPrompt(dados);
    const respostaIA = await chamarGemini(prompt);

    const textoIA = respostaIA?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    let planoEstruturado = null;

    try {
      planoEstruturado = JSON.parse(textoIA);
    } catch {
      planoEstruturado = { erro: "Não foi possível converter a resposta em JSON", textoIA };
    }

    const { data, error } = await supabase.from('planos_aula').insert([{
      titulo: dados.titulo,
      serie_ano: dados.serie_ano,
      disciplina: dados.disciplina,
      duracao_minutos: dados.duracao_minutos,
      habilidade_bncc: dados.habilidade_bncc,
      entrada_usuario: dados,
      resposta_ia: respostaIA,
      plano_gerado: planoEstruturado,
      status: 'gerado'
    }]).select();

    if (error) throw error;

    res.json({ sucesso: true, plano: data[0] });

  } catch (e) {
    console.error(e);
    res.status(500).json({ erro: e.message });
  }
});

app.listen(process.env.PORT, () =>
  console.log(`Servidor rodando em http://localhost:${process.env.PORT}`)
);
