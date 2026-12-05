from pathlib import Path
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT = Path(__file__).resolve().parent
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
sec.top_margin, sec.bottom_margin = Cm(1.8), Cm(1.8)
sec.left_margin = sec.right_margin = Cm(2)
sec.footer_distance = Cm(.8)
for name in ['Normal', 'Title', 'Subtitle', 'Heading 1', 'Heading 2', 'List Bullet']:
    style = doc.styles[name]
    style.font.name = 'Calibri'
    style.font.color.rgb = RGBColor(0, 0, 0)
    style.paragraph_format.widow_control = True
normal = doc.styles['Normal']
normal.font.size = Pt(11)
normal.paragraph_format.space_after = Pt(7)
normal.paragraph_format.line_spacing = 1.1
doc.styles['Title'].font.size = Pt(25)
doc.styles['Title'].font.bold = True
doc.styles['Title'].paragraph_format.space_after = Pt(10)
doc.styles['Subtitle'].font.size = Pt(12)
doc.styles['Subtitle'].paragraph_format.space_after = Pt(12)
for name, size in [('Heading 1', 16), ('Heading 2', 12)]:
    doc.styles[name].font.size = Pt(size)
    doc.styles[name].font.bold = True
    doc.styles[name].paragraph_format.space_before = Pt(12)
    doc.styles[name].paragraph_format.space_after = Pt(7)
    doc.styles[name].paragraph_format.keep_with_next = True
doc.styles['List Bullet'].paragraph_format.space_after = Pt(5)

def p(text, style=None):
    return doc.add_paragraph(text, style)

def h(text):
    return doc.add_heading(text, level=1)

def bullet(text):
    return p(text, 'List Bullet')

def table(headers, rows, widths):
    t = doc.add_table(rows=1, cols=len(headers))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    for col, width in zip(t.columns, widths):
        col.width = Cm(width)
    for i, head in enumerate(headers):
        t.rows[0].cells[i].text = head
    for row in rows:
        cells = t.add_row().cells
        for i, text in enumerate(row):
            cells[i].text = text
    for rindex, row in enumerate(t.rows):
        trpr = row._tr.get_or_add_trPr()
        keep = OxmlElement('w:cantSplit'); trpr.append(keep)
        if rindex == 0:
            repeat = OxmlElement('w:tblHeader'); trpr.append(repeat)
        for cindex, cell in enumerate(row.cells):
            cell.width = Cm(widths[cindex])
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            pr = cell._tc.get_or_add_tcPr()
            fill = OxmlElement('w:shd')
            fill.set(qn('w:fill'), '243E4A' if rindex == 0 else ('F2F5F7' if rindex % 2 == 0 else 'FFFFFF'))
            pr.append(fill)
            margins = OxmlElement('w:tcMar')
            for edge, value in [('top', 85), ('bottom', 85), ('left', 100), ('right', 100)]:
                el = OxmlElement('w:' + edge); el.set(qn('w:w'), str(value)); el.set(qn('w:type'), 'dxa'); margins.append(el)
            pr.append(margins)
            borders = OxmlElement('w:tcBorders')
            for edge in ['top', 'left', 'bottom', 'right']:
                el = OxmlElement('w:' + edge)
                for key, value in [('val', 'single'), ('sz', '5'), ('color', 'D9D9D9')]:
                    el.set(qn('w:' + key), value)
                borders.append(el)
            pr.append(borders)
            for para in cell.paragraphs:
                para.paragraph_format.space_after = Pt(0)
                para.paragraph_format.line_spacing = 1.05
                if cindex == 0:
                    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
                for run in para.runs:
                    run.font.size = Pt(10.5)
                    run.font.bold = rindex == 0
                    run.font.color.rgb = RGBColor.from_string('FFFFFF' if rindex == 0 else '000000')
    p('').paragraph_format.space_after = Pt(0)
    return t

p('Proposta de dinâmica musical para colaboradores da FIEB', 'Title')
p('Encontro de 22 de dezembro de 2026', 'Subtitle')
p('Facilitador proposto: Carlos Veiga Filho\nPúblico previsto: 13 colaboradores\nDuração: 2 horas')
p('Proponho realizar uma experiência musical coletiva com a canção “Pra melhorar”, na interpretação de Marisa Monte, Seu Jorge e Flor. Os participantes construirão uma versão da peça a partir dos conhecimentos que já possuem, com orientação musical e uma conversa final sobre liderança e trabalho em equipe.')
p('A atividade dará à gestão uma oportunidade de observar como escuta, distribuição de responsabilidades, comunicação e coordenação contribuem para um resultado comum. A execução musical será acompanhada de reflexão sobre situações vividas pelo próprio grupo.')
h('Objetivos do encontro')
bullet('Valorizar os conhecimentos e as contribuições de cada colaborador, incluindo diferentes níveis de experiência musical.')
bullet('Exercitar a escuta entre colegas e a cooperação para realizar uma tarefa compartilhada.')
bullet('Evidenciar o papel do líder, gestor ou maestro ao reconhecer capacidades, definir uma direção e coordenar as contribuições.')
bullet('Identificar práticas de comunicação e organização que possam ser levadas ao cotidiano da equipe.')
h('Participação dos colaboradores')
p('O levantamento inicial identificou quatro participantes com habilidades instrumentais. As funções serão combinadas com eles e poderão ser ajustadas durante o encontro.')
table(['Participante', 'Contribuição musical proposta'], [
    ['Renata', 'Violão na base harmônica e apoio à participação com pequenos instrumentos de percussão.'],
    ['Lucas', 'Bateria com pulsação simples e intensidade adequada às vozes.'],
    ['Marilda', 'Teclado como apoio harmônico e referência para as entradas vocais.'],
    ['Oniracy', 'Flauta em uma passagem curta e triângulo em um trecho combinado; violão como alternativa.'],
], [3, 14])
p('Patrícia, gerente, Flávia, James, Giulianna, David, Luciana, Otávio, Fátima e Tanuzia serão convidados a escolher formas de participação, como canto coletivo, condução de um trecho vocal ou percussão simples. Seus conhecimentos serão reconhecidos no início da atividade.')

doc.add_page_break()
h('Roteiro do encontro')
p('Os tempos abaixo são contados a partir do início da atividade. Instrumentos e recursos de som deverão estar montados e conferidos previamente.')
table(['Tempo', 'Etapa', 'Como acontecerá'], [
    ['0 a 15 min', 'Acolhimento e escuta', 'Apresentação do desafio, audição da canção e identificação do que será necessário para executá-la em conjunto.'],
    ['15 a 30 min', 'Mapa das contribuições', 'Apresentação dos conhecimentos, interesses e possibilidades de cada participante. Combinação das primeiras funções.'],
    ['30 a 45 min', 'Primeira construção', 'Experimentação de um trecho curto. O grupo propõe como se organizar e realiza uma primeira tentativa, com acompanhamento do facilitador.'],
    ['45 a 55 min', 'Leitura da experiência', 'Conversa breve sobre o que ajudou, quais dificuldades surgiram e quais decisões ainda precisam ser tomadas.'],
    ['55 a 60 min', 'Pausa', 'Água e descanso breve.'],
    ['60 a 85 min', 'Direção musical', 'Organização do arranjo com o grupo: estrutura, andamento, funções, entradas, intensidade e encerramento.'],
    ['85 a 100 min', 'Ensaio integrado', 'Execução da estrutura construída e ajustes específicos, com orientações claras e nova tentativa.'],
    ['100 a 105 min', 'Execução final', 'Realização contínua da versão coletiva da canção.'],
    ['105 a 120 min', 'Reflexão e fechamento', 'Relação entre a experiência, a atuação da liderança e o trabalho cotidiano. Escolha de uma prática a levar para a equipe.'],
], [2.5, 3.6, 10.9])
h('Organização da versão musical')
p('Será preparado um arranjo simples e flexível, com uma introdução curta, partes vocais acessíveis, um trecho coletivo e um encerramento reconhecível. Violão, teclado, bateria, flauta e percussão terão funções complementares. A tonalidade e a extensão serão ajustadas às vozes e ao tempo disponível.')
p('O facilitador poderá trabalhar uma versão reduzida da canção, preservando começo, desenvolvimento e final. As orientações serão dadas de modo acessível para que todos compreendam os sinais de entrada, continuidade e encerramento.')

doc.add_page_break()
h('Liderança e reflexão sobre o trabalho')
p('A condução tornará perceptível o papel da liderança ao escutar o grupo, reconhecer capacidades, estabelecer prioridades e organizar responsabilidades. O facilitador explicará as decisões musicais e convidará os participantes a perceber seus efeitos na execução.')
p('A primeira tentativa terá uma tarefa clara e condições reais de realização. As iniciativas e lideranças espontâneas serão acolhidas. A reflexão usará acontecimentos observáveis, como entradas em conjunto, equilíbrio entre vozes e instrumentos, continuidade e clareza do encerramento.')
p('Patrícia participará da construção musical como integrante do grupo. No fechamento, poderá relacionar a experiência à gestão depois de ouvir as percepções dos colegas.')
p('Perguntas que orientarão a conversa final:')
bullet('Em que momento sua contribuição encontrou lugar no conjunto? Que ajuda você recebeu ou ofereceu?')
bullet('Quais decisões e orientações ajudaram o grupo a avançar?')
bullet('Como a liderança acolheu as contribuições e coordenou a execução?')
bullet('Que prática de escuta, comunicação ou organização podemos levar para o trabalho?')
h('Preparação e recursos necessários')
p('Na véspera, os participantes receberão o nome da canção e o link de referência, com o convite para ouvi-la e pensar em como contribuir. O facilitador preparará uma estrutura musical simples e orientações para as diferentes partes.')
bullet('Renata levará violão e os pequenos instrumentos de percussão que tiver disponíveis.')
bullet('Lucas levará pratos, caixa e baquetas. A organização confirmará a disponibilidade do restante da bateria e dos suportes necessários.')
bullet('Marilda levará teclado; Oniracy levará violão, flauta e triângulo.')
bullet('A organização definirá local e horário, acesso antecipado para montagem, cadeiras em semicírculo, tomadas e espaço para os instrumentos.')
bullet('Os recursos de amplificação, cabos, suportes e reprodução da música serão conferidos conforme o ambiente. Deverá haver água disponível para os participantes.')
h('Resultado esperado e encaminhamento')
p('Espera-se concluir uma execução musical coletiva com participação dos 13 colaboradores e produzir uma reflexão sobre a contribuição de cada pessoa e a importância da liderança para coordenar um projeto. Ao final, o grupo será convidado a escolher uma prática concreta de colaboração para aplicar no trabalho.')
p('Para viabilizar o encontro, solicita-se à gestão a reserva de duas horas para os participantes e o alinhamento das condições de espaço, montagem e recursos de som com o facilitador.')

footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
run = footer.add_run('FIEB  |  22 de dezembro de 2026  |  ')
run.font.size = Pt(9)
field = OxmlElement('w:fldSimple'); field.set(qn('w:instr'), 'PAGE')
footer._p.append(field)
doc.core_properties.title = 'Proposta de dinâmica musical para colaboradores da FIEB'
doc.core_properties.author = 'Carlos Veiga Filho'
doc.core_properties.subject = 'Encontro musical sobre colaboração e liderança em 22 de dezembro de 2026'
out = ROOT / 'Proposta_Dinamica_Musical_FIEB_22-12-2026.docx'
doc.save(out)
print(out)
