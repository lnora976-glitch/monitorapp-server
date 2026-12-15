import React, { useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  TextInput, 
  Alert,
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

// URL do seu servidor no PC (troque pelo seu IP real)
const SERVER_URL = 'http://192.168.88.22:3000';; // <-- TROQUE PELO SEU IP!

const categories = [
  { id: '1', name: 'Jogos', icon: '🎮', color: '#FF5733' },
  { id: '2', name: 'Lives', icon: '📡', color: '#FFC300' },
  { id: '3', name: 'Anúncios', icon: '📢', color: '#DAF7A6' },
  { id: '4', name: 'Notícias', icon: '📰', color: '#33FF57' },
  { id: '5', name: 'Outros', icon: '📁', color: '#33FFF5' },
];

export default function HomeScreen({ navigation }) {
  const [url, setUrl] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(null);

  // Função para enviar o monitor para o servidor
  const handleAddMonitor = async () => {
    if (!url || !selectedCategory) {
      Alert.alert('Erro', 'Preencha a URL e selecione uma categoria!');
      return;
    }

    try {
      const response = await fetch(`${SERVER_URL}/api/add-monitor`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: url,
          tipo: selectedCategory.name,
          userId: 'usuario_teste' // Depois podemos melhorar isso
        }),
      });

      const data = await response.json();
      
      if (data.monitor) {
        Alert.alert('Sucesso!', `Monitor adicionado: ${url}`);
        setUrl('');
        setSelectedCategory(null);
      } else {
        Alert.alert('Erro', data.error || 'Não foi possível adicionar o monitor');
      }
    } catch (error) {
      Alert.alert('Erro de Conexão', 'Não foi possível conectar ao servidor.\n\nVerifique se:\n1. O servidor está rodando no PC\n2. O celular está no mesmo Wi-Fi\n3. O IP está correto');
      console.error(error);
    }
  };

  return (
    <LinearGradient colors={['#1a1a1a', '#2d2d2d']} style={styles.container}>
      <Text style={styles.title}>Monitor App</Text>
      
      {/* Formulário para adicionar monitor */}
      <View style={styles.form}>
        <Text style={styles.formTitle}>➕ Adicionar Novo Monitor</Text>
        
        <TextInput
          style={styles.input}
          placeholder="Cole a URL aqui (ex: https://twitch.tv/...)"
          value={url}
          onChangeText={setUrl}
          placeholderTextColor="#666"
        />
        
        <Text style={styles.formSubtitle}>Selecione a categoria:</Text>
        
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoriesRow}>
          {categories.map((cat) => (
            <TouchableOpacity
              key={cat.id}
              style={[
                styles.categoryChip,
                { backgroundColor: selectedCategory?.id === cat.id ? cat.color : '#333' }
              ]}
              onPress={() => setSelectedCategory(cat)}
            >
              <Text style={styles.categoryChipText}>
                {cat.icon} {cat.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        
        <TouchableOpacity 
          style={styles.addButton} 
          onPress={handleAddMonitor}
        >
          <Text style={styles.addButtonText}>🚀 Adicionar Monitor</Text>
        </TouchableOpacity>
      </View>

      {/* Grade de Categorias */}
      <ScrollView contentContainerStyle={styles.grid}>
        {categories.map((cat) => (
          <TouchableOpacity 
            key={cat.id}
            style={[styles.card, { backgroundColor: cat.color }]}
            onPress={() => {
              setSelectedCategory(cat);
              // Depois navegaremos para Feed
            }}
          >
            <Text style={styles.icon}>{cat.icon}</Text>
            <Text style={styles.name}>{cat.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 20,
    marginTop: 50,
  },
  form: {
    backgroundColor: '#222',
    margin: 20,
    padding: 20,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#444',
  },
  formTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 15,
  },
  formSubtitle: {
    fontSize: 14,
    color: '#aaa',
    marginBottom: 10,
  },
  input: {
    backgroundColor: '#333',
    color: '#fff',
    padding: 15,
    borderRadius: 10,
    fontSize: 16,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: '#555',
  },
  categoriesRow: {
    marginBottom: 15,
  },
  categoryChip: {
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 10,
  },
  categoryChipText: {
    color: '#000',
    fontWeight: 'bold',
    fontSize: 14,
  },
  addButton: {
    backgroundColor: '#0099ff',
    padding: 15,
    borderRadius: 10,
    alignItems: 'center',
  },
  addButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    padding: 20,
  },
  card: {
    width: '48%',
    height: 120,
    borderRadius: 15,
    marginBottom: 15,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  icon: {
    fontSize: 40,
    marginBottom: 10,
  },
  name: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#000',
  },
});