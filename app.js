import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Home from './Home';
import Feed from './Feed';
import Notifications from './Notifications';
import Viewer from './Viewer';

const Stack = createNativeStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Home">
        <Stack.Screen 
          name="Home" 
          component={Home} 
          options={{ headerShown: false }} 
        />
        <Stack.Screen 
          name="Feed" 
          component={Feed} 
          options={{ title: 'Meus Monitores' }} 
        />
        <Stack.Screen 
          name="Notifications" 
          component={Notifications} 
          options={{ title: 'Notificações' }} 
        />
        <Stack.Screen 
          name="Viewer" 
          component={Viewer} 
          options={{ title: 'Visualizador' }} 
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}