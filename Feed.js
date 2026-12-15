import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function FeedScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Feed de Notícias</Text>
      <Text style={styles.subtitle}>Aqui aparecerão as novidades da categoria escolhida.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a1a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  subtitle: {
    color: '#ccc',
    fontSize: 16,
  },
});// Dentro do Feed.js, onde você tem o item da lista:
<TouchableOpacity 
  style={styles.card}
  onPress={() => navigation.navigate('Viewer', { item: itemData })} 
  // itemData deve ser o objeto que contém a URL e o tipo
></TouchableOpacity>